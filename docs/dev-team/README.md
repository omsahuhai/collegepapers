# Four-agent feature pipeline for CollegePapers

Planner → Coder → Tester → Reviewer → Om's sign-off. Each role works in a fresh agent context and reads the prior handoffs. The orchestrator waits at each gate. A failing test stops the run before review. This adapts [Ray Fu's four-agent guide](https://www.raycfu.com/guides/four-agent-dev-team) to Codex and ChatGPT Work.

## Where things live

| Path | Purpose |
| --- | --- |
| `docs/dev-team/agents/*.toml` | Source definitions for Planner, Coder, Tester, and Reviewer |
| `docs/dev-team/REFERENCES.md` | Exact project docs each role must consult for the systems it touches |
| `docs/dev-team/PROMPTS.md` | Automatic Codex prompt and four manual prompts |
| `.codex/agents/*.toml` | Project registration for named Codex agents with pinned models |
| `.pipeline/<run-id>/` | Local reports and starting commit for one feature |

Each run produces `request.md`, `spec.md`, `changes.md`, `test-results.md`, and `review.md`, stopping early when a gate fails. Run folders are ignored by Git. Save the reports before removing a worktree if you want to keep them.

## 1. Agent definitions already in the repository

The project role templates are in [docs/dev-team/agents](agents/). The Codex registrations in `.codex/agents/` already exist on the reviewed base. If a new checkout lacks them, first verify the branch and bring in the reviewed registration files through Git.

Planner and Reviewer are configured for `gpt-6.2-sol` with Medium reasoning. Coder and Tester are configured for `gpt-6.1-terra` with Medium reasoning. If a named Codex agent or model is unavailable, report that gate. The manual prompts remain available for Antigravity.

## 2. Run all four agents in Codex on Mac

1. Open the ChatGPT desktop app, switch to **Codex**, and open CollegePapers. Add `/Users/omsahu/Created/Code/AI/collegepapers` if needed.
2. Start a fresh chat. Choose **Worktree** below the composer and select the authorized branch containing your setup commit. Choose workspace write access for the run so Coder and Tester can save files.
3. Copy **Codex · run the whole team** from [PROMPTS.md](PROMPTS.md). Fill in a task ID, an approval level from the Standard Preamble, and your feature request with acceptance criteria. For a first run, use a small local task at L2 that can be tested offline. If the app rejects a model, the orchestrator should report it and stop.
4. Send the prompt. The chat shows the agents in order. Open each subagent thread to inspect activity. Use **Open** in the worktree chat header to open the same checkout in your IDE and watch file changes. If a check needs dependencies that are missing from the worktree, use the project’s local setup there.
5. Read the reports in `.pipeline/<run-id>/`. If a stage is blocked, resolve the blocker and resume in the same chat and checkout. If you change the implementation, repeat verification and review against the new diff.
6. Review the diff and verdict. Use the normal branch and PR workflow once the founder authorizes publishing the candidate.

Local runs need the Mac awake and online. Agents inherit enabled skills, MCP tools, and sandbox permissions from the parent Codex chat. Use skills relevant to the task. The Reviewer is directed by its instructions to edit only the review report.

## 3. Run the same handoffs in ChatGPT Work on Mac

The Work model picker controls each Work chat. The Codex TOML files only pin models for named Codex agents.

1. Prepare a clean feature checkout with the setup files. You can use a feature branch in your existing folder or a separate worktree. Write down its absolute path.
2. In the new ChatGPT desktop app, select **ChatGPT → Work**, then open that exact local folder or project and grant access. All four chats must use the same checkout.
3. Choose a unique run ID such as `catalogue-empty-state-01`. Start a Work chat called **Planner**. Paste the shared header from [PROMPTS.md](PROMPTS.md) with the path, run ID, and role filled in, followed by the Planner block and your feature request.
4. If the spec says READY, open a fresh **Coder** Work chat with the same folder and run ID. Paste the shared header with `coder` and the Coder block.
5. After IMPLEMENTED, repeat with a fresh **Tester** chat. After PASS, repeat with a fresh **Reviewer** chat. Open `review.md` and inspect the diff yourself.
6. If Work cannot access the local folder or run project commands, open four separate Codex chats on the same feature checkout and use the same role prompts. For automatic delegation in a single chat, use the Codex workflow above.

Regular **Chat** can help draft or review handoffs and diffs you share with it. Use **Work** with local access or **Codex** to edit the checkout and run tests.

[OpenAI desktop modes](https://help.openai.com/en/articles/20001275-chatgpt-work-and-codex) · [Codex subagents](https://developers.openai.com/codex/subagents) · [Codex worktrees](https://developers.openai.com/codex/app/worktrees)

## 4. Resume in Antigravity

1. Open the repository, fetch upstream and compare the current refs to [Handover](../HANDOVER.md). Read [Future work](../FUTURE_WORK.md) and the founder's PRO-10 brief, then use an isolated feature branch. Keep existing changes and branches intact.
2. Use the [manual role prompts](PROMPTS.md) in separate Antigravity agent sessions when supported, or run the stages with separate review and test contexts using the same file handoffs. Codex's `.codex/agents/*.toml` pins Codex agents and models only. The role definitions in [agents](agents/) and the status gates are portable. Verify the same candidate diff in all stages and pause at a required founder gate.
3. Keep `.env` and `.pipeline` private and out of commits. Use Node 24, the checked-in lockfile, Git, the documented Python tooling for release/SEO checks and Docker/Supabase CLI for the disposable integration fixture. Repository setup works without installing an agent skill. The standard hosted fixture is defined in [GitHub Actions](../../.github/workflows/v2-fixture.yml).
4. The prior Codex workspace used the installed Supabase skill (catalogued as `supabase:supabase`) and Vercel verification skill (`vercel:verification`) for read-only provider verification. These external skills and the GitHub, Supabase and Vercel connectors are optional helpers, with no repository runtime dependency. Antigravity installation and account access were not audited. If a connector or skill is unavailable, use the authorized provider dashboard or documented CLI with the existing isolated scopes. Obtain the required access through the founder if needed. Do not copy credentials or agent-local cache directories between workspaces.

Run the smallest relevant checks and record actual results in the normal handoff. Protected release approval stays with the founder. The optional Obsidian references are historical inputs, while current code, tracked docs and verified provider evidence control implementation.
