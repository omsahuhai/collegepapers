import 'server-only';
import { cache } from 'react';
import { listVisiblePapersForStudent } from '../data/papers.js';
import { readFeatureFlags } from '../feature-flags.js';

export const subjectPapers = cache(async (institutionId, offeringId, subjectId) =>
  listVisiblePapersForStudent({ institutionId, offeringId, subjectId })
);

export const subjectFeatureFlags = cache(() => readFeatureFlags(
  ['previous_year_papers', 'ai_paper_intelligence'],
  { optionalKeys: ['ai_paper_intelligence'] }
));
