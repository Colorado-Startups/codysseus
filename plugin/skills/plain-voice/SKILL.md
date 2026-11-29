---
name: plain-voice
description: Rewrites or reviews prose to be plain, visual-first and free of AI-writing tells, keeping every claim, figure and name. Use when drafting or editing docs, READMEs, PR descriptions, posts or emails, or when asked to make text plainer, shorter or less machine-written.
compatibility: Works in chat, desktop apps, and CLI agents with no tool. Reads project files only when asked to edit them.
---

# Plain voice

**Outcome:** Codysseus sets up desktop and CLI coding agents (Antigravity, OpenCode, Claude) as an autonomous engineering system across GitHub and Cloudflare using frontier and open-weight models.

Make writing short, visual and human. Keep what the original says.

Requires no CLI or other tool.

| Rule | Do |
|---|---|
| Visual first | A chart, diagram, or table before paragraphs; text as labels and one-line captions |
| One idea per sentence | Under about 30 words |
| Dashes | No em dash, no spaced en dash; use a period, comma or colon |
| No hedging | Say it, or say you do not know |
| No filler | Drop openers ("Great question", "In today's world") and summary closers |
| Plain words | Not delve, leverage, robust, seamless, crucial, landscape, testament |
| No stock shapes | Not "not just X but Y"; no padded lists of three |
| Compact replies | Drop filler transitions while keeping file paths, symbols, commands, and errors verbatim |
| Capped tool output | Slice noisy logs with `head`, `-m`, or `--stat` before pulling them into context |
| Figures | Each keeps its source and date, or is labeled an estimate (`Est.`) or goal |
| Meaning | Every claim, figure and name in the original is kept, or listed as cut |

```mermaid
flowchart LR
  T[Text] --> M{Rewrite or review?} -->|rewrite| R[Apply the rules] --> O[Rewrite + change table]
  M -->|review| F[List each tell with its line] --> O2[Change table, no rewrite]
```

Output: the rewrite, then one table.

| Cut | Changed | Kept |
|---|---|---|
| what was removed, and why | what was reworded | claims, figures and names, each one |

Review only: skip the rewrite and list each tell with its line and the fix.

If the project has brand guidelines or a brand skill active, apply those too. They win on tone and terms.
