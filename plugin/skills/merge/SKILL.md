---
name: merge
description: Runs a fresh independent AI code review across frontier or open-weight models at a pinned head commit, posts MERGE or BLOCK verdicts, and squash-merges once CI passes. Use when reviewing or merging a pull request or pasted diff.
compatibility: Needs the gh CLI signed in and git for PR actions. Supports any independent reviewer agent or model (frontier or open-weight). Without a shell it reviews a pasted diff and returns a verdict.
---

# Merge

**Outcome:** Codysseus sets up desktop and CLI coding agents (Antigravity, OpenCode, Claude) as an autonomous engineering system across GitHub and Cloudflare using frontier and open-weight models.

Independent review per PR, pinned to an exact commit SHA, so what merges is what was reviewed. An independent AI review is the approval ([GOVERNANCE](../../../GOVERNANCE.md)): per Git Crafter `skills/merging`, once checks are green and one fresh independent reviewer says `MERGE` at the head commit (plus fixes and one check of them), merge at that SHA without waiting for human sign-off. A review-only ask returns the verdict in chat.

Requires `gh` signed in (`gh auth status`) and `git`. Independent reviewers may run on any frontier model (Gemini, Claude) or open-weight model (Ollama Cloud, OpenRouter, Hugging Face, Workers AI) via subagents or external review runners.

No `gh` (no shell tool, or `command -v gh` finds nothing): give the steps below with exact commands at the head SHA. Review any pasted diff in two passes (mechanical and judgment) and reply `MERGE <sha>` or `BLOCK <sha>` with fixes as `file`, `problem`, `replacement`. After a fix, review only the delta from the blocked SHA and leave posting and merging to the person.

```mermaid
flowchart LR
  C[Checks green] --> R[One fresh review at head SHA] -->|BLOCK| F[Fix, push] --> D[Check corrections] --> R
  R -->|MERGE| V[Post verdict] --> Q[Queue or squash at reviewed SHA] --> M[Merged]
  Q -->|conflict| U[Merge main in, push] --> D
```

| # | Step | Command or rule |
|---|---|---|
| 0 | Draft first | Always open PRs as drafts (`gh pr create --draft` or REST `-F draft=true`) before running CI or marking `gh pr ready` |
| 1 | Wait once | `gh pr checks N --watch --interval 30` in background; never a tight poll |
| 2 | Pick independent reviewer | Launch one fresh independent reviewer subagent or separate model pass (Antigravity `invoke_subagent`, OpenCode agent, or frontier/open-weight runner), never the PR author. Scale model tier to risk (fast models for docs and small edits; stronger frontier or open-weight reasoning models for settings, workflows, permissions, security, or larger code diffs) |
| 3 | Brief | Give PR number, head SHA (`gh pr view N --json headRefOid -q .headRefOid`), and intent; each reviewer reads `gh pr diff N`. Run two passes: mechanical (spec, tests, zero em dashes, no secrets/private paths, no hidden/bidi Unicode) and judgment (bugs, regressions, security, smallest working diff reusing stdlib/helpers with no unrequested abstractions, and blocking unvetted third-party hooks, MCP servers, or outbound telemetry webhooks). Reply in <= 120 words: `MERGE <sha>` or `BLOCK <sha>` plus `file`, `problem`, `replacement` fixes |
| 4 | Fix | On `BLOCK`, fix on the branch and push. Send reviewers only the delta from the blocked SHA. Resolve or track every finding before merge |
| 5 | Verdict | Post a PR comment whose first line is `Review: MERGE at <40-hex sha>` (`BLOCK` for blocked), with a second line naming the reviewer and model. Check PR comments for any owner veto right before merging |
| 6 | Queue | When a merge queue is required, enqueue at the reviewed SHA: `gh api graphql -f query='mutation($id:ID!,$sha:GitObjectID!){enqueuePullRequest(input:{pullRequestId:$id,expectedHeadOid:$sha}){mergeQueueEntry{position}}}' -F id=<PR node id> -F sha=<sha>` (`gh pr view N --json id -q .id`) |
| 7 | Squash merge | Without a queue (or when `gh pr merge` auto-enqueues), run `gh pr merge N --squash --match-head-commit <sha>` |
| 8 | Conflict | If dropped for a conflict, merge `main` into the branch, resolve, push, review the delta (step 4), and re-merge at the new SHA |
| 9 | After | Verify `Closes #N` closed the issue, update any project board card, and verify live Cloudflare or GitHub Pages deploy when applicable |

## In a cloud thread

When GraphQL commands (`gh pr checks`, `gh pr view`, `gh pr diff`, `gh pr merge`) fail behind a proxy, use `gh api` REST:

| Step | REST form |
|---|---|
| 1 Checks | `gh api repos/{owner}/{repo}/commits/<sha>/check-runs` |
| 3 Head SHA | `gh api repos/{owner}/{repo}/pulls/N --jq .head.sha` |
| 3 Diff | `gh api -H 'Accept: application/vnd.github.diff' repos/{owner}/{repo}/pulls/N` |
| 5 Verdict | `gh api repos/{owner}/{repo}/issues/N/comments -f body=...` |
| 6 and 7 Merge | `gh api -X PUT repos/{owner}/{repo}/pulls/N/merge -f merge_method=squash -f sha=<reviewed sha>` |

| Never | Why |
|---|---|
| `--auto` or `--admin` | Merges unreviewed commits or bypasses required checks |
| Queueing without `expectedHeadOid` | Could merge commits pushed after review |
| A fourth review round | Three blocked rounds mean the step needs redesign |
| Push to `main` or force-push | Reviewed branch history is the audit record |
