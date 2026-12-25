import { useLanguage } from '../LanguageProvider';
import styles from '../../styles/components/study-materials.module.css';

export default function StudyMaterials({ files }) {
  const { t } = useLanguage();
  return (
    <section className={styles.section} aria-labelledby="study-materials">
      <h2 id="study-materials">{t('archive.studyMaterials')}</h2>
      <div className={styles.files}>
        {files.map(({ href, pages, unit }) => (
          <a key={href} href={href} target="_blank" rel="noopener noreferrer">
            {unit ? t('archive.unitNotes', { unit }) : t('archive.syllabus')}
            <span>PDF · {t(pages === 1 ? 'archive.page' : 'archive.pages', { pages })}</span>
          </a>
        ))}
      </div>
    </section>
  );
}
