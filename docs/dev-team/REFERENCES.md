# CollegePapers document routing

Resolve repository paths from the root of the checkout the pipeline is working in.

1. Before your stage, read `.agents/Standard Preamble.md` for operating rules, `.agents/Standard Report.md` for reporting and evidence, and `docs/HANDOVER.md` for founder decisions and current system context.
2. For optional historical context, read `Context/ai-context/PROJECT_BIBLE.md` in the local Obsidian planning vault, `GLOSSARY.md`, and `BRANCH_AND_STACK.md`, plus `Context/DECISIONS_LOG_AND_MEMORY.md`. Inspect other files in that Context directory when relevant to the task. Continue from the repository and verified provider evidence if these local notes are unavailable.
3. Use the table to open the relevant sections of every document that matches the request, spec, or changed files. A feature can span several rows.
4. Verify current behavior against the source and migrations in this checkout. Treat historical snapshots as historical. If required docs are missing or a conflict changes what you can safely do, report the path and stop before proceeding on that assumption.

| Work touches | Read |
| --- | --- |
| Catalogue, eligibility, curriculum, visibility, schema, or RLS | `docs/architecture/02-adr-and-erd.md` |
| Admin routes, sessions, roles, permissions, or audit behavior | `docs/runbooks/admin-panel-reference.md` |
| Caching, rendering, session cache, or query performance | `docs/architecture/04-caching-and-performance.md` |
| AI extraction, processing jobs, or student AI features | `docs/architecture/03-ai-pipeline-design.md` |
| Paper storage, upload, or download | `docs/database-v2/STORAGE.md` |
| Test execution or any database-connected verification | `docs/runbooks/testing-and-real-data-safety.md` |
| Pilot onboarding or real paper intake | `docs/PILOT_ONBOARDING.md` |
| Catalogue export, backup, or restore format | `docs/EXPORT_FORMAT.md` |
| SEO, pSEO, sitemap, indexing, or Search Console | `docs/runbooks/search-console.md` |
| Release, hosted branching, or recovery | `docs/runbooks/production-development-cutover.md` |
| Prior work, deferred work, or next-task planning | `docs/PROGRESS.md` and `docs/FUTURE_WORK.md` |

The standard report applies to the task as a whole. Stage handoffs keep the status line required by `docs/dev-team/PROMPTS.md`. The orchestrator uses the standard report for the final summary. In the manual workflow, ask the Reviewer to provide the summary alongside the verdict. Report any progress log or commit item still pending for the founder's sign-off.
