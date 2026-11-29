# Process maps

**Outcome:** **Codysseus (`v2.0.0`)** measures engineering workflows across **Antigravity, OpenCode, Ollama, Zed, Goose, and Claude Desktop**, keeping Quality, Speed, and Consumption calibrated on real collector signals.

Seventeen active maps for an agent-driven repo (`12` core process maps, `pr-flow` and `hooks` page maps, `2` [cross-page maps](#brief-and-runtime-two-maps-that-span-several-pages), and `desktop-clients`), each step held to one collector-backed metric. Use them on your Process page once the pack is in your `quality/config.json` `packs` ([README](../README.md#quickstart)). Steps marked 🔒 read the machine that runs the sessions, so they show only on a `--local` page.

## Guard: a tool call, through the guards, to run or blocked

```mermaid
flowchart LR
  call["🔒 Call"] --> block["🔒 Block"] --> message["🔒 Message"]
  block --> change["Change"]
```

| Step | Ideal | Metric |
|---|---|---|
| Call | Auto mode and deny rules stop one-way doors; their refusals, and the hooks' blocks, are the count | `blockers.guard_blocks_per_100_calls` |
| Block | A block names its fix, so the session moves on in seconds | `blockers.latest_block_seconds` |
| Message | The rule and the fix, nothing more | `blockers.latest_block_tokens` |
| Change | A rule change lands with one regression case | `blockers.enforcement_reverts` (public) |

## Decide: a question or blocker, to Claude's call or the owner's queue

```mermaid
flowchart LR
  arise["🔒 Arise"] --> decide["🔒 Claude decides"] --> clear["🔒 Clear"]
  arise --> queue["🔒 Owner's queue"] --> clear
  arise --> plan["🔒 Plan"] --> clear
```

| Step | Ideal | Metric |
|---|---|---|
| Arise | Surfaces once with its fix named | `blockers.costly` |
| Claude decides | Decides within its delegation, records reason and reversal in the PR | `blockers.latest_block_tokens` |
| Owner's queue | Only questions and human steps reach the owner | `claude_settings.prompts_per_100_calls` |
| Plan | Checked once before it is shown, so it runs as first shown with no reply needed | `desktop_app.plans_first_pass` |
| Clear | Each blocker that costs more than it helps is fixed or removed by PR | `blockers.costly` |

## Equip: every capability on, app-wide, and put to work

The rule every step serves: [All on, app-wide](../templates/claude/README.md#all-on-app-wide).

```mermaid
flowchart LR
  on["🔒 On"] --> source["🔒 Source"] --> keep["🔒 Keep"] --> connect["🔒 Connect"] --> fix["🔒 Fix"] --> stale["🔒 Restore"]
```

| Step | Ideal | Metric |
|---|---|---|
| On | No setting turns a plugin, skill or connector off; a session ignores what it does not need | `desktop_app.off_switches` |
| Source | 🅰 official marketplaces or 🅱 Anthropic's reviewed directory, official equivalents beside custom copies, which stay on; anything else named | `desktop_app.plugins_untrusted` |
| Keep | A listing over budget is fixed by `skillListingBudgetFraction`, never by turning one off | `desktop_app.listing_tokens` |
| Connect | Every listed connector connected before the first prompt | `desktop_app.connectors_pending` |
| Fix | A connector that fails or needs a sign-in is repaired or signed in | `desktop_app.connectors_broken` |
| Restore | An install left off is turned back on; only a record whose project folder is gone is removed | `desktop_app.plugins_stale` |

| Tier | Marketplace name | Rule |
|---|---|---|
| 🅰 Anthropic | `claude-plugins-official`, `knowledge-work-plugins`, `claude-for-legal`, `claude-for-financial-services`, `life-sciences` … | ✅ prefer |
| 🅱 Reviewed | Anthropic's directory on claude.ai (`anthropic-plugin-directory` in the desktop app) | ✅ allow |
| 🅲 Community | `claude-community` | ⚠️ no 🅰/🅱 equivalent only |
| 🅳 Third-party | everything else | ❌ add the official one beside it, or name a reason in `kept_plugins`; it stays on |

Tiers follow [plugin security](https://code.claude.com/docs/en/plugins/security) (read 2026-11-14): Claude Code accepts the official and community names only from `github.com/anthropics/`.

## Publish: a plugin or skill, from its first SKILL.md to Anthropic's directory

```mermaid
flowchart LR
  write["Write"] --> trim["Trim"] --> test["Test"] --> measure["Measure"] --> validate["Validate"] --> clear["Clear"]
```

| Step | Ideal | Metric |
|---|---|---|
| Write | Names and descriptions follow Anthropic's authoring rules: third person, saying when | `practices.skill_rules` |
| Trim | Always-on names and descriptions stay short | `practices.listing_tokens` |
| Test | Three eval cases per skill prove it fired | `practices.skills_under_three_evals` |
| Measure | Each skill beats no plugin on Haiku, Sonnet and Opus | `practices.skills_without_lift` |
| Validate | The developer portal finds nothing that blocks or stops validation | `practices.directory_blocks` |
| Clear | Nothing is held for a reviewer | `practices.directory_holds` |

Every Publish step reads the repo's committed files, so all six show on the public page. The rules, one row each with its doc, are in [`collectors/practices/practices-rules.mjs`](../collectors/practices/practices-rules.mjs), from Anthropic's [plugin pre-submission checklist](https://claude.com/docs/plugins/pre-submission-checklist) and [skill authoring best practices](https://platform.claude.com/docs/en/agents-and-tools/agent-skills/best-practices) (both read 2026-11-15). Eval reports are `claude plugin eval` `aggregate-result.json` files, one per model, at `quality/evals/<plugin>.haiku.json`, `.sonnet.json` and `.opus.json` (`params.eval_reports` on [`targets/practices.json`](../targets/practices.json)).

## Visibility: every repo of an org, from one audit run to public or private

```mermaid
flowchart LR
  list["List"] --> probe["Probe"] --> scan["Scan"] --> decide["Decide"] --> record["Record"]
```

| Step | Ideal | Metric |
|---|---|---|
| List | One run lists every repo with its visibility and archived flag | `visibility.audit_seconds` |
| Probe | A private repo's Pages site is private and does not load signed out | `visibility.private_public_pages` |
| Scan | Public history carries only noreply or org author emails, on every branch | `visibility.personal_author_emails` |
| Decide | A repo stays public only with secret scanning and push protection on | `visibility.public_without_secret_scanning` |
| Record | One collect run on the Quality page, a tenth of the token's hourly requests | `visibility.requests` |

Probe and Decide need an admin token: in CI without `ADMIN_READ_TOKEN` they read not measured, never 0. The [`visibility`](../plugin/skills/visibility/SKILL.md) skill runs the same audit in a session.

## Project: a task from the project chat to a merged pull request

```mermaid
flowchart LR
  brief["Brief"] --> load["Load"] --> delegate["Delegate"] --> route["Route"] --> ship["Ship"] --> merge["Merge"]
```

| Step | Ideal | Metric |
|---|---|---|
| Brief | Each guard is said in a file a cloud thread reads | `code_project.guard_rules_missing` |
| Load | Each instruction file stays under 200 lines | `code_project.instruction_lines` |
| Delegate | A read-only subagent lists only reading tools | `code_project.agents_unsafe` |
| Route | Each subagent names its model | `code_project.agents_without_model` |
| Ship | The draft pull request opens within 10 minutes of the first commit | `code_project.draft_pr_minutes` |
| Merge | A green pull request merges within a day | `code_project.ready_to_merge_hours` |

Every step reads repo files or the last 30 days of merged `claude/` pull requests, so all six show on the public page. A repo with no merged `claude/` pull request, or no agent files, reads not measured, never 0. Set it up with the [Code Project template](../templates/claude/code-project/README.md).

## Ship: a ready repo, through a tracked and reviewed thread, to a merged pull request

```mermaid
flowchart LR
  ready["Ready"] --> track["🔒 Track"] --> build["🔒 Build"] --> check["Check"] --> review["🔒 Review"] --> merge["🔒 Merge"]
```

| Step | Ideal | Metric |
|---|---|---|
| Ready | AGENTS.md, a CLAUDE.md that imports it, templates, CI and settings are in place | `code_project.setup_missing` |
| Track | Each piece of work is an issue or card, and its pull request is merged, not closed | `claude.pr_merge_share` |
| Build | A thread idle past the one hour cache is replaced, not revived | `code_project.idle_revivals` |
| Check | The pull request opens as a draft and CI runs before a person reads it | `code_project.draft_first_share` |
| Review | A reviewer that did not write the change reads it at its head commit | `claude.escaped_bugs_per_10_prs` |
| Merge | A green, reviewed pull request squash merges, each costing fewer tokens | `code_project.tokens_per_merged_pr` |

## Environment: a thread's machine, from the cloud environment to a local session

```mermaid
flowchart LR
  say["Say"] --> push["🔒 Push"] --> local["🔒 Hand off"] --> ask["🔒 Ask less"] --> spend["🔒 Spend"]
```

| Step | Ideal | Metric |
|---|---|---|
| Say | A thread reads its GitHub route, where network and variables live, and when work goes local | `code_project.cloud_rules_missing` |
| Push | A push reaches GitHub in seconds | `blockers.git_push_seconds` |
| Hand off | A local or Remote Control session is archived when its task ends | `desktop_app.sub_sessions_closed` |
| Ask less | A session runs without stopping for approval | `claude_settings.prompts_per_100_calls` |
| Spend | The fullest plan window stays under its goal | `tokens.plan_used` |

## Remember: a fact or recurring job, from the files a thread reads to a scheduled task

```mermaid
flowchart LR
  say["Say"] --> load["🔒 Load"] --> save["🔒 Save"] --> clean["🔒 Clean"] --> schedule["Schedule"]
```

| Step | Ideal | Metric |
|---|---|---|
| Say | Each rule about memory and tracking sits in a file a thread loads | `code_project.memory_rules_missing` |
| Load | The largest file every session loads stays under 200 lines | `instructions.lines_before_action` |
| Save | The memory index head stays short | `instructions.memory_index_tokens` |
| Clean | A rule, skill or agent no recent session used is put to work or fixed, never turned off or removed | `instructions.unused` |
| Schedule | Each recurring job is a named scheduled task | `code_project.tasks_missing` |

## Which part of a Code Project each map covers

Each part is a group on the Code Project tab. The engine's tab parts table holds at most eight rows, so related parts share a group: plugins and skills with connectors, and the project with its settings.

| Part (tab group) | Map |
|---|---|
| Project and settings | Ship (Ready), Project |
| Coordinator and threads | Decide, Project |
| Cloud environment and Mac | Environment |
| Plugins, skills, connectors | Equip |
| Memory and instructions | Remember, Project |
| Scheduled tasks | Remember (Schedule) |
| PR auto-fix | Ship (Check) |
| Shipping and merging | Ship |

Source of truth: [`guard.json`](guard.json), [`decide.json`](decide.json), [`equip.json`](equip.json), [`publish.json`](publish.json), [`visibility.json`](visibility.json), [`project.json`](project.json), [`ship.json`](ship.json), [`environment.json`](environment.json), [`remember.json`](remember.json), [`setup.json`](setup.json), [`memory.json`](memory.json), [`schedule.json`](schedule.json).

## Code Project page maps: Setup, Memory and Schedule

Each lane scores collector-backed tabs of a Code Project (retired `cp-*` zero-collector stubs were removed cleanly). Every lane with `needs: "local-files"` shows only on a `--local` page; `cp_hooks.unsafe_hooks`, `cp_threads.attributed_share`, and `cp_pr_auto_fix.skipped_tests` also appear on the public Process page.

| Map | Coverage |
|---|---|
| `setup` | General settings/effort/model fit, Environment gaps & MCP health, Local first command |
| `memory` | Context tokens, Memory start & stale notes, Hooks safety & speed, Skills tokens |
| `schedule` | Thread attribution, Scheduled tasks, Hooks latency, PR auto-fix tests, Skills tokens |

## Brief and Runtime: two maps that span several pages

A page has one map, so these two score the readings that cut across pages. Brief follows guards, thread startup, and memory readiness. Runtime follows a thread's repo setup, environment, settings, scheduled runs, and token spread.

```mermaid
flowchart LR
  write["Write"] --> load["Load"] --> stale["Fresh notes"] --> start["Green start"]
  setup["Setup"] --> env["Environment"] --> settings["Settings"] --> run["Run"] --> fresh["Fresh"] --> spend["Spend"]
```

| Map | Step | Ideal | Metric |
|---|---|---|---|
| `brief` | Write | Each guard is said in a file a cloud thread reads | `code_project.guard_rules_missing` |
| `brief` | Load | The memory index adds few tokens to a thread at start | `cp_memory.start_tokens` |
| `brief` | Fresh notes | Memory notes stay current against recent repo state | `cp_memory.stale_notes` |
| `brief` | Green start | A branch reaches its first green CI commit quickly | `cp_threads.first_green_minutes` |
| `runtime` | Setup | Every file a cloud thread needs is in the repo | `code_project.setup_missing` |
| `runtime` | Environment | The environment holds every host and variable the project needs | `cp_environment.environment_gaps` |
| `runtime` | Settings | Every project setting matches the plan | `cp_general.settings_gaps` |
| `runtime` | Run | The latest run of every scheduled task ends without an error | `cp_scheduled_tasks.task_failures` |
| `runtime` | Fresh | Some scheduled task has run within the week | `cp_scheduled_tasks.hours_since_last_run` |
| `runtime` | Spend | No single thread spends most of the project's tokens | `cp_threads.largest_thread_token_share` |

Five of these readings (`environment_gaps`, `settings_gaps`, `task_failures`, `hours_since_last_run` and `largest_thread_token_share`) read small record files that the machine holding the setting saves under `quality/data/` ([`code-project-records.mjs`](../collectors/code-project/code-project-records.mjs), params on `cp_general.settings_gaps` in [`code-project-tabs.json`](../targets/code-project-tabs.json)). A missing, undated or old record is not measured, never 0, and the public page leaves these readings out.

Eleven more readings (skill, plugin and hook text sizes, hook time, thread start time, first command time, effort and model share, needed servers that failed, Context and folder size) are read from this machine's session transcripts and folders by [`code-project-local.mjs`](../collectors/code-project/code-project-local.mjs), and the memory index size and stale notes by [`code-project-memory.mjs`](../collectors/code-project/code-project-memory.mjs). Each keeps lengths, counts, times and names only. A param left empty, a folder that is not there or no transcript in the window is not measured, never 0, and the public page leaves these readings out.

## Page maps: one per page

Each consolidated Code Project page has one process map, six steps at most, scoring Quality, Speed and Consumption using real collectors. The index of all `4` pages is [`page-index.json`](../templates/claude/code-project/page-index.json); the kit to add one is [`page/`](../templates/claude/code-project/page/README.md).

```mermaid
flowchart LR
  tab["Collector-backed tabs"] --> page["4 consolidated pages"] --> map["Map: 4 to 6 steps"] --> score["Score 0 to 100"]
```

| Page | Tabs Covered | Map |
|---|---|---|
| 🛰️ Threads and Attribution | `cp-threads` | `project` |
| 🔀 Pull Requests and Auto-Fix | `cp-pr-auto-fix` | `pr-flow` |
| ⚙️ Workspace, Environment and Tasks | `cp-general`, `cp-environment`, `cp-work-locally`, `cp-scheduled-tasks` | `setup` |
| 🧠 Context, Memory, Hooks and Skills | `cp-context`, `cp-memory`, `cp-hooks`, `cp-plugins`, `cp-skills` | `memory` |

Steps that read local files show only on a `--local` page. A step on `code_project.*`, `cp_hooks.unsafe_hooks`, `cp_threads.attributed_share`, `cp_threads.first_green_minutes`, or `cp_pr_auto_fix.*` also shows on the public page.
