// Public course resources are shared by all colleges teaching the same PRSU subject.
const prsuSoftwareEngineering = {
  subjectId: '4108bc7c-34e5-40a3-986b-7a73b3066920',
  directory: 'https://inwwoxirmmmhtjpdeflm.supabase.co/storage/v1/object/public/study-materials/prsu/bca/cbcs-2024/semester-3/casc-07',
  files: [
    { name: 'syllabus', pages: 1 },
    { name: 'unit-1', pages: 20, unit: 1 },
    { name: 'unit-2', pages: 29, unit: 2 },
    { name: 'unit-3', pages: 15, unit: 3 },
  ],
};

export function getStudyMaterials(subjectId) {
  if (subjectId !== prsuSoftwareEngineering.subjectId) return [];
  const { directory, files } = prsuSoftwareEngineering;
  return files.map(file => ({ ...file, href: `${directory}/${file.name}.pdf` }));
}

// Key by the exact published paper, including its exam session and variant.
export function getAnswerBook(paperId) {
  if (paperId !== 'bb3bd269-92ba-8b7b-8c7c-c4bc23a33df9') return null;
  return {
    examCode: 'A-2510',
    href: `${prsuSoftwareEngineering.directory}/dec-jan-2026-27/a-2510-answer-book.pdf?download=PRSU-BCA-Sem-3-CASC-07-A-2510-Answer-Book.pdf`,
  };
}
