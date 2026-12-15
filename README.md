# CollegePapers

CollegePapers provides a catalogue of previous question papers organized by institution, course and subject. It includes an administration panel for managing catalogue data and papers. AI processing is paused in production.

Start with the [current handover](docs/HANDOVER.md). The [public catalogue](https://www.collegepapers.site/) includes PRO-9 search discovery. PRO-10 programmatic SEO remains a separate planned task.

## Architecture and environments

The application uses Next.js 16.5.1, Supabase for data and storage, Vercel for deployment, and Gemini through `@google/genai` for AI processing. Development and production use separate environments and databases.

## Local setup

Use Node 24 (`.nvmrc`) and install the dependencies with `npm ci`. Copy `.env.example` to `.env`, then fill in the settings needed for your local work. Local Supabase settings must refer only to the development project. See the [environment inventory](docs/runbooks/environment-variables.md) for conditional requirements and access boundaries.

Run `npm run dev` to start the development server. `npm run build` builds the application and `npm start` starts a production build. `npm run lint` checks application source.

## Testing and operations

`npm run test:unit` runs offline unit tests; `npm run test:env` checks the development environment guard. `npm run test:integration` runs the guarded database-connected integration sequence; `npm run test:all` adds unit tests to that sequence. These broad database suites are for disposable targets only. Use the [testing runbook](docs/runbooks/testing-and-real-data-safety.md). The [test suite map](docs/runbooks/test-suite-map.md) maps historical script names to their current locations.

Other scripts include `check:env`, `check:clean`, `export:catalogue`, `extract:dryrun`, `seed:volume`, and `admin:create`. See [package.json](package.json) for their commands and the runbooks for their operating requirements.

## Release and development process

Follow the [production and development cutover runbook](docs/runbooks/production-development-cutover.md) for the reviewed release process. The [four-agent workflow](docs/dev-team/README.md) describes planning, implementation, testing, and review.

The [documentation index](docs/README.md) lists living and historical documents.

## License

Proprietary software. Copyright 2026 Om Sahu. All rights reserved. Open-source licensing is not offered for now. See [LICENSE](LICENSE).
