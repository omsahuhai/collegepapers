import React from 'react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { requireAdminSession } from '../../../../../../lib/admin/session.js';
import { supabase } from '../../../../../../lib/supabase.js';
import { UUID_REGEX } from '../../../../../../lib/admin-auth.js';
import { ADMIN_UNAUTHORIZED_PATH } from '../../../../../../lib/admin/constants.js';
import {
  canRoleManageInstitutionPaper,
  PAPER_MANAGEMENT_ROLES,
} from '../../../../../../lib/admin/paper-guards.js';
import AdminPlaceholder from '../../../AdminPlaceholder.jsx';
import styles from '../../../../../../styles/admin/admin.module.css';

export const dynamic = 'force-dynamic';

export default async function PaperIntelligencePlaceholderPage({ params }) {
  const session = await requireAdminSession({
    allowedRoles: PAPER_MANAGEMENT_ROLES,
  });

  const paperId = params?.id || '';
  if (!UUID_REGEX.test(paperId)) {
    notFound();
  }

  const { data: paper } = await supabase
    .from('papers')
    .select(
      'id, conducting_institution_id, original_filename, examination_session, examination_year, is_published, institution:institutions!papers_conducting_institution_id_fkey(id, name, code)'
    )
    .eq('id', paperId)
    .maybeSingle();

  if (!paper) {
    notFound();
  }

  if (!canRoleManageInstitutionPaper(session, paper.conducting_institution_id)) {
    redirect(`${ADMIN_UNAUTHORIZED_PATH}?reason=forbidden`);
  }

  return (
    <div style={{ display: 'grid', gap: '1rem' }}>
      <div>
        <Link href="/admin/papers" className={styles.backLink}>
          ← Back to Papers Console
        </Link>
      </div>
      <AdminPlaceholder
        title={`AI Intelligence · ${paper.original_filename || 'Paper'}`}
        phaseLabel="Task 8.5"
        summary={`Per-paper AI extraction inspection, extracted questions tree, and comparison group analytics for ${paper.examination_session} (${paper.examination_year}) are coming soon in Task 8.5.`}
        institution={paper.institution || session.institution}
        plannedItems={[
          {
            title: 'Extracted Questions & Marks',
            description: 'Inspect structured paper_questions, topic tags, syllabus weightage, and document quality.',
          },
          {
            title: 'Processing Job Telemetry',
            description: 'View paper_processing_jobs history, attempts, and error diagnostics.',
          },
          {
            title: 'Comparison Group Trends',
            description: 'Review Historian question_clusters and group_analytics linked to this paper.',
          },
        ]}
      />
    </div>
  );
}
