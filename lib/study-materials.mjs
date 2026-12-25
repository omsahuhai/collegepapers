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
