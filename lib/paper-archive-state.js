import { extractPaperYear } from './share.js';

export function formatExamLabel(value, { title = false } = {}) {
  const label = String(value || 'Question Paper').trim();
  const cia = /^cia[\s-]*(i{1,3}|[0-9]+)$/i.exec(label);
  if (!cia) return label;
  const number = ({ I: '1', II: '2', III: '3' })[cia[1].toUpperCase()] || String(Number(cia[1]));
  return title ? `CIA - ${number}` : `CIA ${number}`;
}

export function paperArchiveTitle(paper) {
  return paper.examination_session?.trim() ||
    [formatExamLabel(paper.exam_type, { title: true }), extractPaperYear(paper)].filter(Boolean).join(' ');
}

const MONTH_ORDER = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12, winter: 12, summer: 6, spring: 3, autumn: 10, monsoon: 8 };
function sessionOrder(session) {
  const words = String(session || '').toLowerCase().match(/[a-z]+/g) || [];
  return MONTH_ORDER[words[0]] || MONTH_ORDER[words[0]?.slice(0, 3)] || 0;
}

function comparePapers(a, b) {
  const year = Number(extractPaperYear(b)) - Number(extractPaperYear(a));
  if (year) return year;
  const session = sessionOrder(b.examination_session) - sessionOrder(a.examination_session);
  if (session) return session;
  const sessionName = String(b.examination_session || '').localeCompare(String(a.examination_session || ''), 'en', { sensitivity: 'base' });
  if (sessionName) return sessionName;
  if (a.paper_variant !== b.paper_variant) return a.paper_variant === 'main' ? -1 : 1;
  return String(a.id).localeCompare(String(b.id));
}

/** Keep both variants together and group using actual assessment identity. */
export function groupArchivePapers(papers, { type = '', year = '' } = {}) {
  const groups = new Map();
  for (const paper of papers) {
    if (type && type !== 'all' && paper.exam_type !== type) continue;
    if (year && year !== 'all' && extractPaperYear(paper) !== year) continue;
    const key = paper.assessment_type_id || paper.examination_category_id || paper.exam_type;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        label: formatExamLabel(paper.exam_type),
        semesterExam: paper.examination_category_code === 'semester_exam',
        order: paper.assessment_display_order ?? Number.MAX_SAFE_INTEGER,
        papers: [],
      });
    }
    groups.get(key).papers.push(paper);
  }
  return [...groups.values()].sort((a, b) => Number(a.semesterExam) - Number(b.semesterExam) || a.order - b.order || a.label.localeCompare(b.label, 'en', { numeric: true }) || String(a.key).localeCompare(String(b.key))).map(group => ({ ...group, papers: group.papers.sort(comparePapers) }));
}

export function archiveFilterHref(pathname, search, patch) {
  const params = new URLSearchParams(search);
  params.delete('category');
  for (const [key, value] of Object.entries(patch)) {
    if ((key === 'type' || key === 'year') && value && value !== 'all') params.set(key, value);
    else if (key === 'type' || key === 'year') params.delete(key);
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}
