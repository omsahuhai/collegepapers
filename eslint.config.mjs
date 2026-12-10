import nextVitals from 'eslint-config-next/core-web-vitals';

export default [
  ...nextVitals,
  { ignores: ['.next/**', 'node_modules/**', 'coverage/**', 'backups/**'] },
  {
    // Existing effect-driven UI synchronization is preserved during the framework upgrade.
    files: [
      'app/admin/(panel)/AdminShell.jsx',
      'app/admin/(panel)/institutions/LogoCropUploader.jsx',
      'app/admin/(panel)/papers/PapersListManager.jsx',
      'components/PapersFilterBar.jsx',
      'components/PassTomorrowModal.jsx',
      'components/ThemeToggle.jsx',
    ],
    rules: { 'react-hooks/set-state-in-effect': 'off' },
  },
  {
    // The bookmark loader retries its own async operation after concurrent edits.
    files: ['hooks/useBookmarks.js'],
    rules: { 'react-hooks/immutability': 'off' },
  },
];
