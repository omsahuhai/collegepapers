# Copy-paste prompts

## Codex · run the whole team

Paste this into a new Codex chat with write access to your feature checkout. Replace the feature block. Fill in the task and its approval level as defined in the project standards.

```text
Run the CollegePapers four-agent feature pipeline for the request below. You are the orchestrator. Explicitly delegate each role to a separate subagent, one at a time, all using this same checkout. Wait for each to finish and check its handoff before proceeding.

Read and follow .agents/Standard Preamble.md, .agents/Standard Report.md, docs/HANDOVER.md, and docs/dev-team/REFERENCES.md before delegating. Include the applicable references in each delegation.

Use the named planner, coder, tester, and reviewer custom agents. Respect their configured model and reasoning effort. If a named agent or configured model cannot be used, stop and report which one is unavailable.

Confirm the current checkout is for this feature, with a clean Git status and a starting commit I can identify. Check the working branch or worktree source branch against the Standard Preamble. Stop if it is outside the authorized scope or contains unrelated changes. Use a new .pipeline/<timestamp>-<feature-slug>/ directory. Save the exact request and starting commit SHA in request.md there. Pass the absolute checkout and run-directory paths to every agent. Never reuse old handoffs.

1. Planner → spec.md. Proceed only if the first line is STATUS: READY. Surface open questions.
2. Coder → changes.md. Proceed only if the first line is STATUS: IMPLEMENTED.
3. Tester → test-results.md. Proceed only if the first line is STATUS: PASS. If a check fails or is blocked, report the command and evidence, then stop.
4. Reviewer → review.md. Report the verdict, findings, and unverified checks. Confirm the reviewer changed no files outside the review report.

Missing or unexpected handoffs stop the run. Keep all work in this checkout and within the task approval level. Give the final summary using the Standard Report. Leave the diff and handoffs for my review without committing, pushing, merging, or deploying.

Task ID and approval level: [fill in]
Feature request:
[Describe current behavior, desired behavior, and 2–3 acceptance criteria.]
```

## ChatGPT Work · four separate chats

Start each chat with access to the same local checkout. Paste the shared header and then one role block. Start the next chat only after the previous handoff passes its gate. The same prompts work in separate Antigravity or Codex agent sessions targeted at the same checkout. See [Antigravity setup](README.md#4-resume-in-antigravity).

**Shared header**

```text
Use this local CollegePapers checkout: [absolute checkout path].
Use this run directory: .pipeline/[unique run ID]/.
Read the developer_instructions in docs/dev-team/agents/[role].toml and act only in that role. Treat the run folder as the handoff between chats. Follow the linked project standards and stay within the approval level in request.md, or the level supplied below for the Planner. Leave the result for founder review without committing, pushing, merging, or deploying. Stop if you cannot access the stated checkout or required handoffs. After your stage, give me the absolute path of your handoff and its status.
```

**1 · Planner** — set `[role]` to `planner`.

```text
Confirm this checkout is clean and isolated for the feature. Create the specified run directory if it does not already exist; if it exists, ask for a fresh run ID. Save this exact request and the current Git HEAD SHA in request.md. Write spec.md following your role instructions.

Task ID and approval level: [fill in]
Feature request: [describe the change and acceptance criteria].
```

**2 · Coder** — set `[role]` to `coder`.

```text
Read request.md and spec.md. Proceed only if spec.md starts with STATUS: READY. Implement the feature and write changes.md.
```

**3 · Tester** — set `[role]` to `tester`.

```text
Read request.md, spec.md, and changes.md. Proceed only if changes.md starts with STATUS: IMPLEMENTED. Write and run the relevant behavior tests and record the outcome in test-results.md.
```

**4 · Reviewer** — set `[role]` to `reviewer`.

```text
Read request.md and all three handoffs. Proceed only if test-results.md starts with STATUS: PASS. Review the full diff against the base SHA in request.md, including new files. Write your verdict in review.md and give the final task summary in chat using .agents/Standard Report.md. Leave application code and tests untouched.
```
