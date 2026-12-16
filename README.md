# CollegePapers

CollegePapers provides a catalogue of previous question papers organized by institution, course and subject. It includes an administration panel for managing catalogue data and papers. AI processing is paused in production.

Start with the [current handover](docs/HANDOVER.md). The [public catalogue](https://www.collegepapers.site/) runs PRO-10 programmatic SEO (`origin/main`). The Brand v1 UI/UX rollout (brand tokens, `BrandMark`, favicons/manifest, redesigned Home, `/about` privacy/legal/contact page, sticky mobile navbar, breadcrumb auto-scroll shadows, and bookmark fly animation) is ready on `brand/identity-v1`.

## Architecture and environments

The application uses Next.js 16.5.1, Supabase for data and storage, Vercel for deployment, and Gemini through `@google/genai` for AI processing. Development and production use separate environments and databases.

## Local setup (new computer)

1. Install Node 24 (`.nvmrc`) and clone the repository.
2. Install dependencies with `npm ci`.
3. Copy `.env.example` to `.env`, then fill in the **development** Supabase project (`ezbssbftfoxedcgshpjn`) values and any optional keys needed for your task. See the [environment inventory](docs/runbooks/environment-variables.md) for conditional requirements and access boundaries.
4. Run `npm run check:env` to verify the environment targets development only, then run `npm run dev` to start the local server. `npm run build` builds the application, `npm start` runs a production build, `npm run lint` lints source files, and `node scripts/check-contrast.mjs` verifies light/dark WCAG contrast ratios.

## Testing and operations

`npm run test:unit` runs offline unit tests; `npm run test:env` checks the development environment guard. `npm run test:integration` runs the guarded database-connected integration sequence; `npm run test:all` adds unit tests to that sequence. These broad database suites are for disposable targets only. Use the [testing runbook](docs/runbooks/testing-and-real-data-safety.md). The [test suite map](docs/runbooks/test-suite-map.md) maps historical script names to their current locations.

Other scripts include `check:env`, `check:clean`, `export:catalogue`, `extract:dryrun`, `seed:volume`, and `admin:create`. See [package.json](package.json) for their commands and the runbooks for their operating requirements.

## Release and development process

Follow the [production and development cutover runbook](docs/runbooks/production-development-cutover.md) for the reviewed release process. The [four-agent workflow](docs/dev-team/README.md) describes planning, implementation, testing, and review.

The [documentation index](docs/README.md) lists living and historical documents.

## License

Proprietary software. Copyright 2026 Om Sahu. All rights reserved. Open-source licensing is not offered for now. See [LICENSE](LICENSE).
