import fs from 'node:fs';
import path from 'node:path';

const cssPath = path.join(process.cwd(), 'styles', 'globals.css');
const css = fs.readFileSync(cssPath, 'utf8');

function extractBlock(source, selectorRegex) {
  const match = source.match(selectorRegex);
  if (!match) {
    throw new Error(`Could not find CSS block matching ${selectorRegex}`);
  }
  const vars = {};
  const varRe = /--([a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
  let m;
  while ((m = varRe.exec(match[1])) !== null) {
    vars[`--${m[1]}`] = m[2].trim();
  }
  return vars;
}

function parseHex(value) {
  const match = String(value || '').match(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/);
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3) {
    hex = hex.split('').map((c) => c + c).join('');
  }
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

function relativeLuminance(rgb) {
  const [r, g, b] = rgb.map((v) => {
    const srgb = v / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const rgbA = parseHex(hexA);
  const rgbB = parseHex(hexB);
  if (!rgbA || !rgbB) {
    throw new Error(`Expected hex colors, got "${hexA}" and "${hexB}"`);
  }
  const l1 = relativeLuminance(rgbA);
  const l2 = relativeLuminance(rgbB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const lightVars = extractBlock(css, /:root\s*\{([\s\S]*?)\n\}/);
const darkVars = extractBlock(css, /\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/);

const checks = [
  // Normal text pairs (>= 4.5:1)
  { label: 'Primary text on page bg', fg: '--text-primary', bg: '--bg-obsidian', min: 4.5 },
  { label: 'Primary text on card', fg: '--text-primary', bg: '--surface-card', min: 4.5 },
  { label: 'Primary text on band', fg: '--text-primary', bg: '--surface-band', min: 4.5 },
  { label: 'Secondary text on page bg', fg: '--text-secondary', bg: '--bg-obsidian', min: 4.5 },
  { label: 'Secondary text on card', fg: '--text-secondary', bg: '--surface-card', min: 4.5 },
  { label: 'Secondary text on band', fg: '--text-secondary', bg: '--surface-band', min: 4.5 },
  { label: 'Secondary text on selected card', fg: '--text-secondary', bg: '--card-selected-bg', min: 4.5 },
  { label: 'Muted text on page bg', fg: '--text-muted', bg: '--bg-obsidian', min: 4.5 },
  { label: 'Muted text on card', fg: '--text-muted', bg: '--surface-card', min: 4.5 },
  { label: 'Muted text on band', fg: '--text-muted', bg: '--surface-band', min: 4.5 },
  { label: 'Text accent on page bg', fg: '--text-accent', bg: '--bg-obsidian', min: 4.5 },
  { label: 'Text accent on blue tint pill', fg: '--text-accent', bg: '--tint-blue', min: 4.5 },
  { label: 'Primary text on blue tint pill', fg: '--text-primary', bg: '--tint-blue', min: 4.5 },
  { label: 'On-accent text on accent-deep button/badge', fg: '--on-accent', bg: '--accent-deep', min: 4.5 },
  { label: 'Tab active text on tab-active-bg', fg: '--tab-active-fg', bg: '--tab-active-bg', min: 4.5 },
  { label: 'On-accent text on emerald download button', fg: '--on-accent', bg: '--accent-emerald', min: 4.5 },
  { label: 'Cyan code/kicker text on card', fg: '--accent-cyan', bg: '--surface-card', min: 4.5 },
  { label: 'Amber warning text on card', fg: '--accent-amber', bg: '--surface-card', min: 4.5 },
  { label: 'Orange/error text on card', fg: '--accent-orange', bg: '--surface-card', min: 4.5 },
  // Large text & UI components (>= 3.0:1)
  { label: 'Display accent (H1 Zero clutter.) on page bg [large >= 3:1]', fg: '--accent-primary', bg: '--bg-obsidian', min: 3.0 },
  { label: 'Primary accent icon on blue tint [UI >= 3:1]', fg: '--accent-primary', bg: '--tint-blue', min: 3.0 },
  { label: 'Hover/focus border on card [UI >= 3:1]', fg: '--border-hover', bg: '--surface-card', min: 3.0 },
  { label: 'Emerald button vs card boundary [UI >= 3:1]', fg: '--accent-emerald', bg: '--surface-card', min: 3.0 },
  { label: 'BrandMark primary ink on page bg [UI >= 3:1]', fg: '--logo-ink', bg: '--bg-obsidian', min: 3.0 },
];

let failed = 0;
for (const [themeName, vars] of [['light', lightVars], ['dark', darkVars]]) {
  console.log(`\n=== WCAG Contrast Check (${themeName}) ===`);
  for (const check of checks) {
    const fgHex = vars[check.fg];
    const bgHex = vars[check.bg];
    if (!fgHex || !bgHex) {
      console.error(`FAIL [${themeName}] ${check.label}: missing token (${check.fg}=${fgHex}, ${check.bg}=${bgHex})`);
      failed += 1;
      continue;
    }
    const ratio = contrastRatio(fgHex, bgHex);
    const pass = ratio >= check.min;
    const status = pass ? 'PASS' : 'FAIL';
    console.log(`${status.padEnd(4)} ${ratio.toFixed(2).padStart(5)}:1 (min ${check.min.toFixed(1)}:1)  ${check.label} [${fgHex} on ${bgHex}]`);
    if (!pass) failed += 1;
  }
}

if (failed > 0) {
  console.error(`\nContrast check failed: ${failed} pair(s) below threshold.`);
  process.exit(1);
}
console.log('\nAll light and dark contrast checks passed.');
