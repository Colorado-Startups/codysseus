# ⚔️ Codysseus Scorecard

<p align="center">
  <img src="plugin/assets/codysseus-icon.png" width="112" alt="Codysseus Hero Armor Champion">
</p>

<p align="center">
  <img src="docs/codysseus-scorecard.svg" alt="Quality, Time, and Cost per Task Scorecard" width="100%">
</p>

<p align="center">
  <img src="docs/codysseus-live-score.svg" alt="Codysseus v2.0.0 Live Telemetry Scorecard (100/100, read 2026-11-29)" width="100%">
</p>

```mermaid
xychart-beta
  title "Live Agnostic Telemetry (Score 100, 81 of 146 read, 2026-11-29)"
  x-axis ["Master", "Quality", "Speed", "Consumption"]
  y-axis "Score (0-100)" 0 --> 105
  bar [100, 99, 100, 100]
```

| Live Signal (`2026-11-29`) | Value | Agnostic Scope |
|---|---|---|
| Master / Pillar Scores | `100` (`Q 99 · S 100 · C 100`) | `81 of 146` read metrics (`local.json`) |
| `claude.instruction_tokens` | `3,782` tok (`<= 4,000` goal) | Path-scoped `rules/delegation-detail.md` (`git-crafter#694`) |
| `simplicity.copy_drift` | `0` (`22/22` in-sync) | Synced `~/.claude` with `git-crafter` `main` |
| `visibility.personal_author_emails` | `0` (`12` public repos) | Predecessor org domain configured in `public-params.json` |
| `security.claude_review_share` | `100%` (`20/20` PRs) | Counts Gemini, Claude, and open-weight verdicts |
| `cp_threads.attributed_share` | `100%` (`10/10` PRs) | Accepts DCO sign-offs and `Co-Authored-By` trailers |
| `code_project.draft_first_share` | `51%` (`51/100` PRs) | Tracks all non-bot branches (`--draft` mandatory) |
| `security.variable_api_secrets` | `0` (`6` workflows) | Replaced retired flat monthly subscription fee check |
| Browser MCP ready | `100%` (`5/5` apps) | Antigravity, Claude Desktop, OpenCode, Zed, Goose |

Site: [codysseus.dev](https://codysseus.dev) · 3D Command Center: [codysseus.app](https://codysseus.app) · Live Quality Pages: [soulcraft-org.github.io/codysseus](https://soulcraft-org.github.io/codysseus/) · [Project #12 Roadmap](https://github.com/orgs/SoulCraft-Org/projects/12)

Historical plugin baseline measured 2026-11-15 at 0.3.0; `plan` re-measured and `visibility` measured 2026-11-19 at 0.4.1 under previous name Claudius · Haiku 5.5, Sonnet 5.5, Opus 5.5 · judged by Sonnet 5.5

## Task Outcomes: Quality, Time, and Cost per Task

Calibrated against Artificial Analysis Coding Agent Index v2.1 (benchmark chart read `2026-11-28`, omitting blocked vendors) and Codysseus's live Quality targets:

| Dimension | Tracked Codysseus Targets & Goals | Multi-Model Benchmark Reference (Artificial Analysis v2.1, `2026-11-28`) |
|---|---|---|
| **Quality of Task** | `claude.pr_merge_share` (`90%`), `claude.first_push_green_share` (`90%`), `claude.escaped_bugs_per_10_prs` (`0.5`), `tokens.waste_share` (`10%`) | Antigravity CLI Gemini 4 Neon `59`, Claude Code Fable 5.2 `58`, Kimi K3.1 Pro `49`, Mistral Large 4 `41`, OpenCode GLM-5.3 `40` |
| **Time per Task** | `lead_time.hours` (`24h` end-to-end), `claude.hours_session_to_pr` (`2h`) | Gemini 4 Neon `30.5m`, Kimi K3.1 Pro `41.8m`, Mistral Large 4 `49.0m`, GLM-5.3 `52.8m`, Fable 5.2 `53.3m` |
| **Cost per Task** | `claude.cost_per_merged_pr_usd` (`$10` USD), `claude.tokens_per_merged_pr` (`2M`), `$0` overage via free open-weight lanes | Mistral Large 4 `$1.34`, Kimi K3.1 Pro `$2.94`, GLM-5.3 `$5.41`, Gemini 4 Neon `$6.86`, Fable 5.2 `$15.47` |

| | 🧩 With plugin | ⬜ Without | 📈 Lift |
|---|---|---|---|
| **Graded tasks passed** | **63%** | 11% | **+52 points**, ± 12 at 95% |

| 📈 Got better | ➖ Same | 📉 Got worse | 🪙 Always-on tokens | ✅ Anthropic's checks |
|---|---|---|---|---|
| **34** of 54 | 20 | **0** | **404** (goal 500) | **12** of 12 |

## 📈 Quality

```mermaid
xychart-beta
  title "Tasks passed by skill, percent: bars with Claudius, line without"
  x-axis ["plan", "plain-voice", "find-plugin", "visibility", "merge", "equip"]
  y-axis "Pass rate" 0 --> 100
  bar [85, 78, 67, 63, 52, 33]
  line [0, 30, 0, 30, 7, 0]
```

| Skill | ⬜ Without | 🧩 With | Lift | Haiku | Sonnet | Opus |
|---|---|---|---|---|---|---|
| `plan` | 0% | **85%** | +85 | +100 | +89 | +67 |
| `plain-voice` | 30% | **78%** | +48 | +33 | +67 | +44 |
| `find-plugin` | 0% | **67%** | +67 | +67 | +67 | +67 |
| `visibility` | 30% | **63%** | +33 | +33 | +33 | +33 |
| `merge` | 7% | **52%** | +44 | +22 | +89 | +22 |
| `equip` | 0% | **33%** | +33 | +33 | +33 | +33 |

Lift is in points: the pass rate with Claudius minus the pass rate without it, on the same task and model.

`plan` was re-measured on 2026-11-19 at plugin 0.4.1, three runs per arm. Its grader requires a `Checked:` line that only Claudius writes, so its without arm scores 0. Its figures measure that line.

`visibility` was measured on 2026-11-19 at plugin 0.4.1, three runs per arm. Its `visibility-private-terms` case never fired the skill in 9 runs and scored 0 in both arms, so its lift comes from the other two cases ([#91](https://github.com/SoulCraft-Org/codysseus/issues/91)).

## 🔀 GitHub

```mermaid
flowchart LR
  P[13 pull requests] --> R[13 reviewed at a named commit]
  R --> B[4 blocked, fixed first]
  R --> M[13 merged at the reviewed commit]
  B --> M
```

| Measure | Value | Compared with |
|---|---|---|
| Graded merge tasks passed | **52%** with Claudius | 7% without |
| Merges pinned to a review verdict | **13 of 13** | observed, no comparison group |
| Defects blocked and fixed before merge | **4** pull requests | observed, no comparison group |

Observed on two repos on 2026-11-15: `claudius` #68 to #73 and `git-crafter` #134 to #140.

## 🪙 Consumption

| Measure | Value | Reference |
|---|---|---|
| Always-on tokens, six skills | **404** | goal 500 · Claude Code flags a plugin at 2,000 |
| Right skill picked with 102 plugins on | **8 of 8** | skills listed by name only · plugin 0.3.0 |
| Skill listing at that setting | **12,300** tokens | 107,616 with every description shown · plugin 0.3.0 |

| Skill | Always on | When used |
|---|---|---|
| `plan` | ~70 | ~1,000 |
| `merge` | ~70 | ~1,100 |
| `equip` | ~70 | ~990 |
| `visibility` | ~60 | ~770 |
| `find-plugin` | ~60 | ~460 |
| `plain-voice` | ~70 | ~340 |
| **All six** | **404** | |

The rows are Claude Code's rounded estimates (`claude plugin details`, plugin 0.4.1, read 2026-11-19); its own total is 404. The Best practices tab estimates the same listing at 389, by characters ÷ 4.

## ✅ Standards

<details><summary>12 of 12 of Anthropic's published checks at goal</summary>

| Check | Now | Goal | Read from |
|---|---|---|---|
| Findings that block a directory submission | 0 | 0 | Best practices tab |
| Findings held for an Anthropic reviewer | 0 | 0 | Best practices tab |
| Directory warnings | 0 | 0 | Best practices tab |
| Directory listing fields missing | 0 | 0 | Best practices tab |
| Skill authoring rules broken | 0 | 0 | Best practices tab |
| Skill files past the size and layout rules | 0 | 0 | Best practices tab |
| Skills that run tools they do not name | 0 | 0 | Best practices tab |
| Largest plugin's always-on tokens (chars ÷ 4) | 389 | 500 | Best practices tab |
| Plugin skills with fewer than three eval cases | 0 | 0 | Best practices tab |
| Plugin skills not shown to beat no plugin | 0 | 0 | Best practices tab |
| Directory portal: blocking findings | 0 | 0 | scan passed at 1d57131 (plugin 0.3.0) |
| Directory portal: policy holds | 0 | 0 | scan passed at 1d57131 (plugin 0.3.0) |

Plugin 0.3.0 passed the directory's scan on 2026-11-15, with warnings only, and is ready to publish. Publishing is requested and waits for an Anthropic reviewer. Nothing is listed yet.

</details>

## 🔬 Method

| What | How |
|---|---|
| Tasks | 18, three per skill, in [plugin/evals](plugin/evals) |
| Runs | 252 agent runs: `merge`, `plain-voice`, `plan` and `visibility` tasks 3 per arm, the rest 1 |
| Tool | `claude plugin eval`, each task with the plugin and without it |
| Scores | [quality/evals](quality/evals), one file per model |
| Interval | 1.96 standard errors of the 54 paired differences |
| Token cost | `claude plugin details` and the [Best practices tab](https://soulcraft-org.github.io/codysseus/#practices) |

| Not shown yet | Why |
|---|---|
| Paired A/B time or cost across Antigravity, OpenCode, Ollama, Zed, and Goose | Agnostic AI review, thread attribution, and Browser MCP parity shipped on `2026-11-29`; per-task cross-client latency and cost collectors remain queued for `git-crafter v8` ([Project #12](https://github.com/orgs/SoulCraft-Org/projects/12)) |
| What people using it think | no survey |
| GitHub figures against a comparison group | none exists; they are observed counts |
| The listing test on other accounts | one account, Opus 5.5 |

## 📚 Built to these rules

| Source (read 2026-11-15) | Rule followed |
|---|---|
| [Anthropic: plugin evals](https://code.claude.com/docs/en/plugin-evals) | show with against without, never a score alone |
| [Anthropic: a statistical approach to model evals](https://www.anthropic.com/research/statistical-approach-to-model-evals) | error bars at 95%, paired differences on the same tasks |
| [Anthropic: measure plugin cost](https://code.claude.com/docs/en/plugins/measure) | always-on tokens, with the 2,000 flag |
| [GitHub: engineering system success playbook](https://github.com/resources/insights/engineering-system-success-playbook) | quality and velocity together |
| [OpenSSF Scorecard](https://github.com/ossf/scorecard) | named checks, each pass or fail |
| [Microsoft: Power BI scorecards](https://learn.microsoft.com/en-us/power-bi/create-reports/service-goals-introduction) | every metric shows a value against a target |
| [Microsoft Research: SPACE](https://www.microsoft.com/en-us/research/publication/the-space-of-developer-productivity-theres-more-to-it-than-you-think/) | never a single metric |
