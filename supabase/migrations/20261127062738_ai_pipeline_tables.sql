-- ============================================================================
-- Migration: 20261126000700_ai_pipeline_tables.sql
-- Domain: AI Processing Queue, Extracted Intelligence, and Structured Questions
-- Implements: Section 6 of Requirements (Asynchronous Decoupled AI Pipeline)
-- Note: Carried over directly from previous baseline; confirmed well-structured by Gap Analysis
-- ============================================================================

-- 1. High-Level AI Intelligence & Topic Weightage per Paper
CREATE TABLE public.paper_intelligence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id uuid NOT NULL UNIQUE REFERENCES public.papers(id) ON DELETE CASCADE,
  status public.paper_processing_status NOT NULL DEFAULT 'pending',
  extracted_text text,
  summary jsonb,
  syllabus_weightage jsonb,
  topic_frequency jsonb,
  model_provider text,
  model_name text,
  prompt_version text,
  error_message text,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_paper_intelligence_paper ON public.paper_intelligence(paper_id);
CREATE INDEX idx_paper_intelligence_status ON public.paper_intelligence(status);

CREATE TRIGGER trg_paper_intelligence_updated_at
BEFORE UPDATE ON public.paper_intelligence
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.paper_intelligence ENABLE ROW LEVEL SECURITY;


-- 2. Structured Questions Extracted from Papers
CREATE TABLE public.paper_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_intelligence_id uuid NOT NULL REFERENCES public.paper_intelligence(id) ON DELETE CASCADE,
  question_number text,
  question_text text NOT NULL,
  normalized_text text,
  marks numeric(6,2) CHECK (marks IS NULL OR marks >= 0),
  section_label text,
  unit_reference text,
  topic_tags text[] NOT NULL DEFAULT '{}',
  display_order integer NOT NULL DEFAULT 1 CHECK (display_order > 0),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_paper_questions_intelligence ON public.paper_questions(paper_intelligence_id);
CREATE INDEX idx_paper_questions_tags ON public.paper_questions USING gin(topic_tags);

ALTER TABLE public.paper_questions ENABLE ROW LEVEL SECURITY;


-- 3. Asynchronous Job Processing Queue for AI Pipelines
CREATE TABLE public.paper_processing_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paper_id uuid NOT NULL REFERENCES public.papers(id) ON DELETE CASCADE,
  status public.paper_processing_status NOT NULL DEFAULT 'pending',
  attempt_count smallint NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  scheduled_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_paper_processing_jobs_paper ON public.paper_processing_jobs(paper_id);
CREATE INDEX idx_paper_processing_jobs_status_sched ON public.paper_processing_jobs(status, scheduled_at);

CREATE TRIGGER trg_paper_processing_jobs_updated_at
BEFORE UPDATE ON public.paper_processing_jobs
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.paper_processing_jobs ENABLE ROW LEVEL SECURITY;
