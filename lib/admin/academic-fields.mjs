import { z } from 'zod';

export const COURSE_CATEGORIES = ['DSC', 'DSE', 'GE', 'AEC', 'SEC', 'VAC', 'IAPC', 'RESEARCH'];
export const PERIOD_KINDS = ['semester', 'annual_part', 'coursework'];

export function periodLabel(kind, number) {
  if (kind === 'annual_part') return 'Part ' + (['I','II','III','IV','V','VI','VII','VIII','IX','X'][number - 1] || number);
  if (kind === 'coursework') return number === 1 ? 'Coursework' : 'Coursework ' + number;
  return 'Semester ' + number;
}

const text = z.string().trim().min(1).max(250);
const duration = z.number().int().positive().max(32767).nullable();
const schemeFields = z.object({
  policy_framework: text.nullable(),
  credit_mechanism: text.nullable(),
  curriculum_framework: text.nullable(),
  normal_duration_years: duration,
  max_duration_years: duration,
  source_documents: z.array(z.object({
    kind: text, reference: text, title: text,
    url: z.url({ protocol: /^https$/ }).refine(url => {
      const parsed = new URL(url);
      return !parsed.username && !parsed.password;
    }),
    issued_on: z.iso.date().optional(),
  })),
  verification_status: z.enum(['verified', 'unverified']),
}).partial();

export function validateSchemeFields(body, existing = {}) {
  const result = schemeFields.safeParse(body);
  if (!result.success) return { error: 'Check the academic framework, duration and HTTPS source details.' };
  const fields = { ...existing, ...result.data };
  if (fields.normal_duration_years && fields.max_duration_years &&
      fields.normal_duration_years > fields.max_duration_years) {
    return { error: 'Maximum duration must be at least the normal duration.' };
  }
  if (fields.verification_status === 'verified' && !fields.source_documents?.length) {
    return { error: 'Add a source document before marking this scheme verified.' };
  }
  return { data: result.data };
}

export function validCourseCategory(value) {
  return value == null || COURSE_CATEGORIES.includes(value);
}
