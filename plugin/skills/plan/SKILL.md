---
name: plan
description: Plans a product, feature, or refactor visually using interactive HTML, 3D graphs, charts, or Mermaid into PR-sized steps, validates once, files issues, and launches parallel workers across clients. Use when outlining what to build or planning changes.
compatibility: Needs the gh CLI signed in and python3 for watch_workers.py to file issues and monitor workers. Visual plans render via generative_ui HTML/3D/SVG, Cloudflare Pages, Mermaid, or Artifacts. Without a shell it writes tables and worker briefs.
---

# Plan

**Outcome:** Codysseus sets up desktop and CLI coding agents (Antigravity, OpenCode, Claude) as an autonomous engineering system across GitHub and Cloudflare using frontier and open-weight models.

The owner outlines the objective. The agent builds a visual-first plan and coordinates multi-client parallel workers.

Requires `gh` signed in (`gh auth status`) and `python3` for `watch_workers.py`. Visuals render via `generative_ui` (interactive HTML, 3D graphs, charts, probability gauges, SVG), Cloudflare Pages previews, or Mermaid/Artifacts.

No `gh` (no shell tool, or `command -v gh` finds nothing): skip the `gh` and session steps, and never say issues were filed or sessions started. Give the step 4 visual/table plan in the reply, then one short brief per independent step for the person to start.

```mermaid
flowchart LR
  O[Outline] --> Q[Up to 4 vision questions] --> E[Equip] --> S[Split PR steps] --> V[Visual Plan] --> C[Check once] --> Y[Show and go] --> I[Issues]
  I --> W[Parallel workers across clients] --> M[Watch] --> R[PR] --> G[merge skill] --> L[Live on Cloudflare or Pages]
```

| # | Step | Do | Primitive |
|---|---|---|---|
| 1 | Define | Read the outline and repo. Ask only vision, product, or billing questions (max 4, each with a recommended default). If no interactive prompt or answer, plan on defaults and list them above the plan | `ask_question` / defaults |
| 2 | Equip | Inventory active skills, plugins, and MCP tools across available clients (Antigravity, OpenCode, Claude, open-weight providers). Pick capabilities per step and defer loading until execution | Tool/skill listing |
| 3 | Split | Cut work into small PR-sized steps (<= 200 changed lines where feasible), each with tests, metric moved, and disjoint files so independent steps run in parallel | Disjoint diff plan |
| 4 | Visual plan | Lead with visuals via `generative_ui` HTML/3D/SVG (dependency graph, probability gauges, metrics, timeline), Cloudflare Pages preview, or Mermaid/Artifacts plus a compact table (`step`, `issue title`, `files`, `test`, `depends on / parallel group`, `metric`, `card`). Minimal prose, zero em dashes | `generative_ui` / Cloudflare Pages / Mermaid / Artifacts |
| 5 | Check and launch | Run the Check table once; fix any failure and update the visual plan. Print the `Checked:` line above the plan. File issues (step 6), then launch one fresh worker per independent step (`invoke_subagent`, `/swarm`, OpenCode worker, or Claude session) with a brief <= 150 words plus the worker contract. Pause only dependent steps for explicit vision/billing/one-way gates | `invoke_subagent` / worktrees |
| 6 | File | Create one issue per step (`gh issue create`, or REST in cloud proxies) with step details and plan link; add feature issues or draft cards to project boards when configured (`gh project list --owner <owner>`) | `gh` |
| 7 | Build | Each worker branches cleanly, runs `gh pr create --draft` (or REST `-F draft=true`) immediately, tests locally before every push, and marks `gh pr ready` only after checks pass (`Closes #<issue>`). File bugs or new ideas immediately after duplicate search (`gh issue list --search`) | Worktrees, `gh` |
| 8 | Watch | Monitor workers via `python3 -I ${CLAUDE_SKILL_DIR}/scripts/watch_workers.py --workers <file> 2>&1` (supports local worktree paths and remote `owner/repo` + branch) or reactive subagent notifications. Cap concurrent watched cloud branches at 8 per GitHub rate budget; nudge/restart stalled workers at most twice | `watch_workers.py` / notifications |
| 9 | Merge | Review and merge each ready PR with the `merge` skill (independent AI reviews across frontier/open-weight models + green CI + pinned head SHA) | `merge` skill |
| 10 | Live | Deploy or verify live pages (Cloudflare `wrangler` / `cf` or GitHub Pages) and update plan status | Cloudflare / Browser |
| 11 | Wrap up | Verify every merged PR closed its issue, moved its card, and removed temporary worktrees | `gh`, `git` |

| Filing in a cloud session | Do |
|---|---|
| Why | Cloud proxies may block GraphQL (`gh issue`, `gh project`); REST works |
| Issue | `gh api repos/<owner>/<repo>/issues -f title=<t> -f body=<b> -f type=Bug` (or `Task`, or `-f 'labels[]=bug'` when issue types are absent; features: `-f type=Feature -f 'labels[]=enhancement'`) |
| Card | `gh api orgs/<owner>/projectsV2/<board>/drafts -f title=<t> -f body=<b>` (or `user/<id>` for user boards) |
| Fallback | List unfiled items in a `To card` table in the PR body |

Paste the worker contract into every worker brief so isolated or cloud workers follow repo rules regardless of host client:

| Worker contract | The worker |
|---|---|
| Model | Runs on the assigned frontier or open-weight model; notes any fallback in the PR body |
| Files | Touches only the files named in its brief |
| Questions | Documents minor judgment calls in the PR body; escalates only vision, billing, or irreversible gates |
| Repo rules | Follows `AGENTS.md` and `CLAUDE.md`. Never pushes to `main`, force-pushes, or commits secrets |
| Findings | Files bugs or ideas immediately after checking for duplicates (or lists them in `To card`) |
| Pushes | Opens a draft PR immediately (`gh pr create --draft` or REST `-F draft=true`), runs targeted tests before every push, avoids half-finished pushes, and marks ready only after checks pass |
| Done when | Stops at the ready PR once brief criteria pass; never approves or merges its own PR |

| Check once, before Show and go | Passes when |
|---|---|
| True | Every file, command, and setting named in the plan was read this session |
| Whole | Every part of the ask has a step and its own verification test |
| Small | Nothing beyond the ask; names any Quality metric moved |
| Equipped | Each step names the skills, plugins, or adapters it uses |
| Owner | Only vision, billing, or one-way items wait for the owner, each with a default |
| Tracked | Every step names its issue title and board carding plan when applicable |

Fix failures once, then print one summary line above the plan: `Checked: True ✅ · Whole ✅ · Small ✅ · Equipped ✅ · Owner ✅ · Tracked ✅ · Changed: <what the check fixed>`.

| Keep usage low | Rule |
|---|---|
| Briefs | Workers start fresh on compact briefs (< 150 words) and load tools on demand |
| Reads | Route wide codebase surveys to lightweight/fast models (Gemini Flash, Haiku, or open-weight models) |
| Waits | React to background notifications or `watch_workers.py` output instead of polling |
| Rounds | At most three review rounds per PR before rethinking the step |
