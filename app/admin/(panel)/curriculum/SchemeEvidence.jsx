import styles from '../../../../styles/admin/admin.module.css';

const frameworkFields = [
  ['policy_framework', 'Policy framework'],
  ['credit_mechanism', 'Credit mechanism'],
  ['curriculum_framework', 'Curriculum framework'],
  ['normal_duration_years', 'Normal duration (years)'],
  ['max_duration_years', 'Maximum duration (years)'],
];

export default function SchemeEvidence({ draft, setDraft }) {
  const sources = draft.source_documents || [];
  const setSources = source_documents => setDraft(old => ({ ...old, source_documents, verification_status: 'unverified' }));
  return (
    <details open={sources.length > 0}>
      <summary>Framework and official sources</summary>
      <div className={styles.form}>
        {frameworkFields.map(([key, label]) => (
          <label key={key} className={styles.fieldGroup}>
            {label}
            <input className={styles.input} type={key.endsWith('_years') ? 'number' : 'text'}
              min={1} value={draft[key] ?? ''} onChange={e => setDraft(old => ({
                ...old, [key]: e.target.value, verification_status: 'unverified',
              }))} />
          </label>
        ))}
        {sources.map((source, index) => (
          <fieldset key={index} className={styles.form}>
            <legend>Source {index + 1}</legend>
            {['kind','reference','title','url'].map(key => (
              <label key={key} className={styles.fieldGroup}>
                {key === 'url' ? 'Public HTTPS URL' : key === 'reference' ? 'Ordinance, regulation or syllabus reference' : key === 'kind' ? 'Document type' : 'Document title'}
                <input className={styles.input} type={key === 'url' ? 'url' : 'text'} value={source[key]}
                  onChange={e => setSources(sources.map((row, i) => i === index ? { ...row, [key]: e.target.value } : row))} />
              </label>
            ))}
            <button type="button" className={styles.smallBtn} onClick={() => setSources(sources.filter((_, i) => i !== index))}>Remove source</button>
          </fieldset>
        ))}
        <button type="button" className={styles.smallBtn} onClick={() => setSources([...sources, { kind: '', reference: '', title: '', url: '' }])}>Add source</button>
        <label>
          <input type="checkbox" disabled={!sources.length} checked={draft.verification_status === 'verified'}
            onChange={e => setDraft(old => ({ ...old, verification_status: e.target.checked ? 'verified' : 'unverified' }))} />
          Verified against official sources
        </label>
      </div>
    </details>
  );
}
