-- Only the reviewed PRSU 2024 framework records are eligible. A college
-- adoption window and its programme's dates are independent. In particular,
-- the Development BCom row starting in 2020 needs a separate review.
UPDATE public.academic_schemes AS scheme
SET policy_framework = 'NEP 2020',
    credit_mechanism = 'CBCS',
    curriculum_framework = 'Chhattisgarh CCFUP',
    normal_duration_years = 4,
    max_duration_years = 7,
    source_documents = jsonb_build_array(
      jsonb_build_object(
        'kind', 'ordinance', 'reference', '210', 'title', 'PRSU FYUGP under NEP 2020',
        'url', 'https://www.prsu.ac.in/backend/web/theme/sub_ordinance/02072024-040600.pdf',
        'issued_on', '2024-06-27'
      ),
      jsonb_build_object(
        'kind', 'regulation', 'reference', '221', 'title', 'PRSU Revised Regulation 221',
        'url', 'https://graciouscollegeofeducation.in/public/assets/pdf/nep-revised-notification.pdf',
        'issued_on', '2025-06-24'
      ),
      jsonb_build_object(
        'kind', 'framework', 'reference', 'CCFUP', 'title', 'Chhattisgarh DHE curriculum framework',
        'url', 'https://www.prsu.ac.in/admin/theme/nep_prsu/pdf/15072024011656.pdf'
      ),
      jsonb_build_object(
        'kind', 'timetable', 'reference', '2024-25', 'title', 'PRSU semester I examination schedule',
        'url', 'https://www.prsu.ac.in/backend/web/theme/examination_uploads/17122024120306.pdf'
      )
    ),
    verification_status = 'verified'
FROM public.institutions AS authority, public.academic_programs AS program
WHERE scheme.authority_institution_id = authority.id AND authority.code = 'prsu'
  AND scheme.academic_program_id = program.id
  AND (program.code, scheme.code) IN (('bca','cbcs-2024'),('bcom','nep-2020'))
  AND scheme.effective_batch_start = 2024 AND scheme.effective_batch_end IS NULL
  AND scheme.is_active AND scheme.verification_status = 'unverified'
  AND scheme.source_documents = '[]'::jsonb
  AND scheme.policy_framework IS NULL AND scheme.credit_mechanism IS NULL
  AND scheme.curriculum_framework IS NULL AND scheme.normal_duration_years IS NULL
  AND scheme.max_duration_years IS NULL;
