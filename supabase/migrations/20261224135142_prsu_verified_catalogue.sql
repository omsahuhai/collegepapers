-- PRSU programme-level evidence only. Do not infer an offering, enrolment
-- window for a college, or a paper from a university curriculum.
DO $$
DECLARE
  authority uuid;
  ug_evidence jsonb;
  entry record;
  programme uuid;
  curriculum uuid;
BEGIN
  SELECT id INTO authority FROM public.institutions
    WHERE code = 'prsu' AND institution_type = 'university' AND is_active;
  IF authority IS NULL THEN RETURN; END IF;

  SELECT source_documents INTO ug_evidence FROM public.academic_schemes
    WHERE authority_institution_id = authority AND code = 'cbcs-2024'
      AND effective_batch_start = 2024 AND verification_status = 'verified'
      AND policy_framework = 'NEP 2020' AND credit_mechanism = 'CBCS';

  FOR entry IN SELECT * FROM (VALUES
    ('ba', 'Bachelor of Arts', 'BA', 'Undergraduate', 'prsu-ba-fyugp-2024', 'NEP 2020', 2024, 8, 'NEP 2020', 'CBCS', 'Chhattisgarh CCFUP', 7, ug_evidence),
    ('bba', 'Bachelor of Business Administration', 'BBA', 'Undergraduate', 'prsu-bba-fyugp-2024', 'NEP 2020', 2024, 8, 'NEP 2020', 'CBCS', 'Chhattisgarh CCFUP', 7, ug_evidence),
    ('bsc-home-science', 'Bachelor of Science in Home Science', 'BSc Home Science', 'Undergraduate', 'prsu-bsc-home-science-fyugp-2024', 'NEP 2020', 2024, 8, 'NEP 2020', 'CBCS', 'Chhattisgarh CCFUP', 7, ug_evidence),
    ('bsc', 'Bachelor of Science', 'BSc', 'Undergraduate', 'bsc-nep-2020', 'NEP 2020', 2024, 8, 'NEP 2020', 'CBCS', 'Chhattisgarh CCFUP', 7, ug_evidence),
    ('msc-environmental-science', 'MSc Environmental Science', 'MSc Environmental Science', 'Postgraduate',
     'prsu-msc-environmental-science-2025', 'CBCS 2025–27', 2025, 4, NULL, 'CBCS', 'LOCF', NULL,
     '[{"kind":"syllabus","reference":"2025–27","title":"PRSU MSc Environmental Science curriculum and syllabus","url":"https://www.prsu.ac.in/backend/web/theme/course/19092025040556EVS%20%20NEP%20Syllabus%202025-27.pdf"}]'::jsonb),
    ('bcom-mcom', 'Integrated BCom–MCom', 'BCom–MCom', 'Integrated',
     'prsu-bcom-mcom-2025', 'Integrated BCom–MCom 2025', 2025, 10, 'NEP 2020', NULL, NULL, NULL,
     '[{"kind":"ordinance","reference":"214","title":"PRSU five-year Integrated BCom–MCom","url":"https://www.prsu.ac.in/backend/web/theme/sub_ordinance/09072025-110238.pdf","issued_on":"2025-07-07"},{"kind":"minutes","reference":"2025–26","title":"PRSU programme intake approval","url":"https://www.prsu.ac.in/backend/web/theme/academic_uploads/23062025111517.pdf"}]'::jsonb)
  ) AS records(program_code, program_name, award, degree_level, scheme_code, scheme_name, start_year,
               periods, policy, mechanism, framework, max_years, sources)
  LOOP
    IF entry.sources IS NULL THEN CONTINUE; END IF;
    INSERT INTO public.academic_programs(code, name, award_name, degree_level)
    VALUES (entry.program_code, entry.program_name, entry.award, entry.degree_level)
    ON CONFLICT (code) DO NOTHING;
    SELECT id INTO programme FROM public.academic_programs
      WHERE code = entry.program_code AND name = entry.program_name AND is_active;
    IF programme IS NULL THEN
      RAISE EXCEPTION 'Review existing programme identity for %', entry.program_code;
    END IF;

    INSERT INTO public.academic_schemes(
      code, name, academic_program_id, authority_institution_id, effective_batch_start,
      effective_batch_end, policy_framework, credit_mechanism, curriculum_framework,
      normal_duration_years, max_duration_years, source_documents, verification_status
    ) VALUES (
      entry.scheme_code, entry.scheme_name, programme, authority, entry.start_year,
      CASE WHEN entry.program_code = 'msc-environmental-science' THEN 2025 END,
      entry.policy, entry.mechanism, entry.framework, entry.periods / 2, entry.max_years,
      entry.sources, 'verified'
    ) ON CONFLICT (code) DO NOTHING;

    UPDATE public.academic_schemes
      SET policy_framework = entry.policy, credit_mechanism = entry.mechanism,
          curriculum_framework = entry.framework, normal_duration_years = entry.periods / 2,
          max_duration_years = entry.max_years, source_documents = entry.sources,
          verification_status = 'verified'
      WHERE code = entry.scheme_code AND academic_program_id = programme
        AND authority_institution_id = authority AND effective_batch_start = entry.start_year
        AND verification_status = 'unverified' AND source_documents = '[]'::jsonb
        AND policy_framework IS NULL AND credit_mechanism IS NULL AND curriculum_framework IS NULL
        AND normal_duration_years IS NULL AND max_duration_years IS NULL;

    SELECT id INTO curriculum FROM public.academic_schemes
      WHERE code = entry.scheme_code AND academic_program_id = programme
        AND authority_institution_id = authority AND effective_batch_start = entry.start_year
        AND verification_status = 'verified' AND source_documents = entry.sources AND is_active;
    IF curriculum IS NULL THEN
      RAISE EXCEPTION 'Review existing curriculum identity for %', entry.scheme_code;
    END IF;

    INSERT INTO public.semesters(academic_scheme_id, semester_number, name, display_order)
    SELECT curriculum, n, 'Semester ' || n, n FROM generate_series(1,entry.periods) n
    ON CONFLICT (academic_scheme_id, semester_number) DO NOTHING;
  END LOOP;

  -- Reg. 221 Appendix IV sets out the fourth-year paths for both programmes.
  -- Course lists depend on the approved discipline and research route.
  INSERT INTO public.semesters(academic_scheme_id, semester_number, name, display_order)
  SELECT s.id, n, 'Semester ' || n, n
    FROM public.academic_schemes s CROSS JOIN generate_series(7,8) n
    WHERE s.authority_institution_id = authority AND s.code IN ('cbcs-2024', 'nep-2020')
      AND s.effective_batch_start = 2024 AND s.verification_status = 'verified'
      AND s.policy_framework = 'NEP 2020' AND s.credit_mechanism = 'CBCS'
  ON CONFLICT (academic_scheme_id, semester_number) DO NOTHING;

  -- P6, pp. 4–5. Only the programme grid is shared here. Qualifying
  -- courses explicitly limited to the SoS require a separate offering.
  INSERT INTO public.scheme_subjects(academic_scheme_id,semester_id,subject_code,subject_name,subject_type,credits)
  SELECT s.id, period.id, grid.code, grid.title, grid.delivery, grid.credits
    FROM public.academic_schemes s
    JOIN public.semesters period ON period.academic_scheme_id = s.id
    JOIN (VALUES
      (1,'ENV101','Fundamentals of Ecology','theory',5),
      (1,'ENV102','Renewable, Non-renewable and Perpetual Resources','theory',5),
      (1,'ENV103','Solid & Hazardous Waste Management','theory',5),
      (1,'ENV104','Instrumental Techniques & Analytical Methods in Environmental Science','theory',5),
      (1,'ENV105','Lab Course 1','practical',3),
      (1,'ENV106','Lab Course 2','practical',2),
      (2,'ENV201','Environmental Pollution and Control: Air and Water','theory',5),
      (2,'ENV202','Meteorology and Climatology','theory',5),
      (2,'ENV203','Environmental Geoscience','theory',5),
      (2,'ENV204','Water and Wastewater Treatment Technologies','elective',5),
      (2,'ENV205','Environmental Pollution and Control: Soil, Radiation and Noise','elective',5),
      (2,'ENV206','Lab Course 3','practical',3),
      (2,'ENV207','Lab Course 4','practical',2),
      (3,'ENV301','Environmental Toxicology','theory',5),
      (3,'ENV302','Environmental Microbiology','theory',5),
      (3,'ENV303','Data Analysis in Environmental Science','theory',5),
      (3,'ENV304','Environmental Biotechnology','theory',5),
      (3,'ENV305','Lab Course 5','practical',3),
      (3,'ENV306','Lab Course 6','practical',2),
      (4,'ENV401','EIA, EA and EMSS','theory',5),
      (4,'ENV402','Environmental Law, Policies and Society','theory',5),
      (4,'ENV403','Remote Sensing and GIS','theory',5),
      (4,'ENV404','Environmental Disaster and Risk','elective',5),
      (4,'ENV405','Environmental Economics and Sustainable Development','elective',5),
      (4,'ENV406','Research Project/Dissertation','practical',5)
    ) grid(num,code,title,delivery,credits) ON period.semester_number = grid.num
    WHERE s.authority_institution_id = authority AND s.code = 'prsu-msc-environmental-science-2025'
      AND s.verification_status = 'verified'
  ON CONFLICT (academic_scheme_id, semester_id, subject_code) DO NOTHING;
END;
$$;
