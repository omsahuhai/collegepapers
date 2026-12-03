#!/usr/bin/env node
/**
 * Idempotent dev-only script to provision an admin account in Supabase Auth + public.admin_roles.
 *
 * Usage:
 *   npm run admin:create
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD=... npm run admin:create
 *   npm run admin:create -- --email you@example.com --reset-password
 *   npm run admin:create -- --email inst@example.com --role institution_admin --institution-id <uuid>
 *
 * Safety:
 *   - Enforces assertDevEnv() so it only ever targets dev ref inwwoxirmmmhtjpdeflm.
 *   - Never hardcodes or prints passwords.
 */
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { createClient } from '@supabase/supabase-js';
import { assertDevEnv } from './assert-dev-env.mjs';

const VALID_ROLES = new Set(['super_admin', 'institution_admin', 'paper_editor']);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split('\n')) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    if (!key || process.env[key] !== undefined) continue;
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    process.env[key] = val;
  }
}

function parseArgs(argv) {
  const opts = {
    email: null,
    role: null,
    institutionId: null,
    resetPassword: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--email' && argv[i + 1]) {
      opts.email = argv[++i];
    } else if (arg === '--role' && argv[i + 1]) {
      opts.role = argv[++i];
    } else if (arg === '--institution-id' && argv[i + 1]) {
      opts.institutionId = argv[++i];
    } else if (arg === '--reset-password') {
      opts.resetPassword = true;
    } else if (arg === '--help' || arg === '-h') {
      console.log(`Usage:
  npm run admin:create [-- --email <email> --role super_admin|institution_admin|paper_editor --institution-id <uuid> --reset-password]

Environment overrides (optional; otherwise prompted interactively):
  ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_ROLE, ADMIN_INSTITUTION_ID`);
      process.exit(0);
    }
  }
  return opts;
}

function promptText(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptHidden(question) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) {
      reject(new Error('Non-interactive terminal detected; provide ADMIN_PASSWORD via environment variable.'));
      return;
    }

    const stdin = process.stdin;
    const stdout = process.stdout;
    stdout.write(question);

    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const onData = (ch) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdin.removeListener('data', onData);
        stdout.write('\n');
        resolve(value);
      } else if (ch === '\u0003') {
        stdin.setRawMode(Boolean(wasRaw));
        stdout.write('\n');
        process.exit(130);
      } else if (ch === '\u007f' || ch === '\b') {
        if (value.length > 0) {
          value = value.slice(0, -1);
          stdout.write('\b \b');
        }
      } else {
        value += ch;
        stdout.write('*');
      }
    };

    stdin.on('data', onData);
  });
}

async function findUserByEmail(supabase, email) {
  const normalized = email.toLowerCase();
  let page = 1;
  const perPage = 200;

  while (true) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`Failed to list Supabase users: ${error.message}`);
    }
    const users = data?.users || [];
    const match = users.find((u) => (u.email || '').toLowerCase() === normalized);
    if (match) return match;
    if (users.length < perPage) return null;
    page += 1;
  }
}

async function ensureAdminRole(supabase, { userId, role, institutionId }) {
  const { data: existing, error: fetchErr } = await supabase
    .from('admin_roles')
    .select('id, user_id, role, institution_id, is_active')
    .eq('user_id', userId)
    .maybeSingle();

  if (fetchErr) {
    throw new Error(`Failed checking existing admin_roles row: ${fetchErr.message}`);
  }

  if (existing) {
    if (
      existing.role === role &&
      existing.institution_id === institutionId &&
      existing.is_active === true
    ) {
      return { created: false, row: existing };
    }
    const { data: updated, error: updateErr } = await supabase
      .from('admin_roles')
      .update({
        role,
        institution_id: institutionId,
        is_active: true,
        revoked_at: null,
        revoked_by: null,
      })
      .eq('id', existing.id)
      .select('id, user_id, role, institution_id, is_active, created_at')
      .single();
    if (updateErr) {
      throw new Error(`Failed updating admin_roles row: ${updateErr.message}`);
    }
    return { created: false, updated: true, row: updated };
  }

  const { data: inserted, error: insertErr } = await supabase
    .from('admin_roles')
    .insert({
      user_id: userId,
      role,
      institution_id: institutionId,
      is_active: true,
    })
    .select('id, user_id, role, institution_id, is_active, created_at')
    .single();

  if (insertErr) {
    throw new Error(`Failed inserting admin_roles row: ${insertErr.message}`);
  }

  return { created: true, row: inserted };
}

async function main() {
  const cwd = process.cwd();
  loadEnvFile(path.join(cwd, '.env'));
  loadEnvFile(path.join(cwd, '.env.local'));

  if (!assertDevEnv(process.env, cwd)) {
    process.exit(1);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseSecretKey =
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseSecretKey) {
    console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY.');
    process.exit(1);
  }

  const args = parseArgs(process.argv.slice(2));
  const emailRaw =
    args.email ||
    process.env.ADMIN_EMAIL ||
    (await promptText('Admin email: '));
  const email = (emailRaw || '').trim().toLowerCase();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.error('Invalid or missing admin email address.');
    process.exit(1);
  }

  const role = (args.role || process.env.ADMIN_ROLE || 'super_admin').trim();
  if (!VALID_ROLES.has(role)) {
    console.error(`Invalid role "${role}". Allowed: ${Array.from(VALID_ROLES).join(', ')}`);
    process.exit(1);
  }

  const institutionIdRaw = args.institutionId || process.env.ADMIN_INSTITUTION_ID || null;
  const institutionId = institutionIdRaw ? institutionIdRaw.trim() : null;

  if (role === 'super_admin' && institutionId) {
    console.error('super_admin role must not specify an institution_id.');
    process.exit(1);
  }
  if (role !== 'super_admin' && (!institutionId || !UUID_REGEX.test(institutionId))) {
    console.error(`Role "${role}" requires a valid --institution-id UUID.`);
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, supabaseSecretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const existingUser = await findUserByEmail(supabase, email);
  let userId;

  if (!existingUser || args.resetPassword || process.env.ADMIN_PASSWORD) {
    let password = process.env.ADMIN_PASSWORD || '';
    if (!password && (!existingUser || args.resetPassword)) {
      password = await promptHidden('Admin password (min 12 chars): ');
      const confirm = await promptHidden('Confirm password: ');
      if (password !== confirm) {
        console.error('Passwords do not match.');
        process.exit(1);
      }
    }

    if (!existingUser) {
      if (password.length < 12) {
        console.error('Password must be at least 12 characters.');
        process.exit(1);
      }
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      if (createErr || !created?.user?.id) {
        console.error(`Failed creating Supabase Auth user: ${createErr?.message || 'unknown'}`);
        process.exit(1);
      }
      userId = created.user.id;
      console.log(`Created Supabase Auth user ${userId} (${email}).`);
    } else {
      userId = existingUser.id;
      if (args.resetPassword) {
        if (password.length < 12) {
          console.error('Password must be at least 12 characters.');
          process.exit(1);
        }
        const { error: updateErr } = await supabase.auth.admin.updateUserById(userId, {
          password,
          email_confirm: true,
        });
        if (updateErr) {
          console.error(`Failed updating password: ${updateErr.message}`);
          process.exit(1);
        }
        console.log(`Updated password for existing Supabase Auth user ${userId} (${email}).`);
      } else {
        console.log(`Found existing Supabase Auth user ${userId} (${email}); keeping current password.`);
      }
    }
  } else {
    userId = existingUser.id;
    console.log(`Found existing Supabase Auth user ${userId} (${email}); keeping current password.`);
  }

  const roleResult = await ensureAdminRole(supabase, { userId, role, institutionId });
  if (roleResult.created) {
    console.log(`Assigned role "${role}" in public.admin_roles.`);
  } else if (roleResult.updated) {
    console.log(`Updated role assignment to "${role}" in public.admin_roles.`);
  } else {
    console.log(`Role "${role}" already assigned in public.admin_roles.`);
  }
}

main().catch((err) => {
  console.error('[admin:create] Failed:', err.message || err);
  process.exit(1);
});
