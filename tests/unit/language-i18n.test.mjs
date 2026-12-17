import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_LANGUAGE,
  TRANSLATIONS,
  formatBytesLocalized,
  normalizeLanguage,
  translate,
  translateCampusInstitutionName,
  translateCategoryLabel,
  translateMetaBadge,
  translateSemesterLabel,
} from '../../lib/i18n/translations.js';

test('normalizeLanguage defaults unknown values to en and preserves hi', () => {
  assert.equal(DEFAULT_LANGUAGE, 'en');
  assert.equal(normalizeLanguage('hi'), 'hi');
  assert.equal(normalizeLanguage('HI'), 'hi');
  assert.equal(normalizeLanguage('en'), 'en');
  assert.equal(normalizeLanguage('fr'), 'en');
  assert.equal(normalizeLanguage(null), 'en');
});

test('Hindi and English translation tables have identical keys and Hindi text uses Devanagari without Latin words', () => {
  const enKeys = Object.keys(TRANSLATIONS.en).sort();
  const hiKeys = Object.keys(TRANSLATIONS.hi).sort();
  assert.deepEqual(hiKeys, enKeys);

  for (const key of hiKeys) {
    const val = TRANSLATIONS.hi[key];
    assert.equal(typeof val, 'string');
    assert.ok(val.trim().length > 0, `Empty Hindi translation for ${key}`);

    // Strip {placeholder} tokens before checking for stray Latin letters.
    const withoutPlaceholders = val.replace(/\{[a-zA-Z0-9_]+\}/g, '');
    assert.equal(
      /[A-Za-z]/.test(withoutPlaceholders),
      false,
      `Hindi translation for ${key} contains Latin letters: ${val}`
    );
  }
});

test('translate interpolates placeholders and falls back cleanly', () => {
  assert.equal(
    translate('hi', 'header.openSavedAria', { count: 3 }),
    'सेव किए पेपर्स खोलें (3 सेव)'
  );
  assert.equal(
    translate('en', 'footer.copyright', { year: 2026 }),
    '© 2026 CollegePapers. All rights reserved.'
  );
  assert.equal(translate('hi', 'missing.key'), 'missing.key');
});

test('helper formatters localize semester, category, campus, meta badges, and byte units', () => {
  assert.equal(translateSemesterLabel('Semester 4', 'hi'), 'सेमेस्टर 4');
  assert.equal(translateSemesterLabel('Semester 4', 'en'), 'Semester 4');
  assert.equal(translateCategoryLabel('private', 'hi'), 'प्राइवेट');
  assert.equal(translateCategoryLabel('regular', 'hi'), 'रेगुलर');
  assert.equal(formatBytesLocalized(0, 'hi'), '0 बाइट्स');
  assert.equal(formatBytesLocalized(1024, 'hi'), '1 केबी');
  assert.equal(formatBytesLocalized(1048576, 'hi'), '1 एमबी');
  assert.equal(
    translateCampusInstitutionName('PRSU (Teaching Departments / Campus)', 'hi'),
    'PRSU (टीचिंग डिपार्टमेंट्स / कैंपस)'
  );
  assert.equal(translateMetaBadge('Campus', 'hi'), 'कैंपस');
  assert.equal(translateMetaBadge('Affiliated Colleges', 'hi'), 'जुड़े हुए कॉलेज');
});
