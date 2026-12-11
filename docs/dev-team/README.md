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

## 1. Install the project agents and commit the setup

Open macOS Terminal. Run these commands to enter the repository, check the branch and working tree, and copy the four agent definitions into the directory Codex reads:

```sh
cd /Users/omsahu/Created/Code/AI/collegepapers
git branch --show-current
git status --short
mkdir -p .codex/agents
cp -i docs/dev-team/agents/{planner,coder,tester,reviewer}.toml .codex/agents/
```

The branch must match the Standard Preamble. If a copy prompts you to replace an existing file, compare it with the source before accepting. These four named agents are required for the one-prompt workflow. Planner and Reviewer use `gpt-6.2-sol` with Medium reasoning. Coder and Tester use `gpt-6.1-terra` with Medium reasoning.

Stage the setup, review the staged diff, and commit it. If unrelated changes are already staged, handle them separately before committing.

```sh
git add -- .gitignore .pipeline/.gitignore docs/dev-team .codex/agents/{planner,coder,tester,reviewer}.toml
git diff --cached --stat
git diff --cached
git commit -m "Set up CollegePapers four-agent workflow"
git status --short
```

A new worktree based on that commit will have the role files and prompts. A local commit is sufficient.

## 2. Run all four agents in Codex on Mac

1. Open the ChatGPT desktop app, switch to **Codex**, and open CollegePapers. Add `/Users/omsahu/Created/Code/AI/collegepapers` if needed.
2. Start a fresh chat. Choose **Worktree** below the composer and select the authorized branch containing your setup commit. Choose workspace write access for the run so Coder and Tester can save files.
3. Copy **Codex · run the whole team** from [PROMPTS.md](PROMPTS.md). Fill in a task ID, an approval level from the Standard Preamble, and your feature request with acceptance criteria. For a first run, use a small local task at L2 that can be tested offline. If the app rejects a model, the orchestrator should report it and stop.
4. Send the prompt. The chat shows the agents in order. Open each subagent thread to inspect activity. Use **Open** in the worktree chat header to open the same checkout in your IDE and watch file changes. If a check needs dependencies that are missing from the worktree, use the project’s local setup there.
5. Read the reports in `.pipeline/<run-id>/`. If a stage is blocked, resolve the blocker and resume in the same chat and checkout. If you change the implementation, repeat verification and review against the new diff.
6. Review the diff and verdict. Use **Create branch here** in the worktree header if you want to keep the change on a branch, following the Standard Preamble for any branch exceptions and subsequent Git actions.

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
