# DESIGN.md

Visual and CSS token contract for Codysseus dashboards, interactive docs, and web surfaces. Plain Markdown contract inspired by Google Stitch `DESIGN.md` conventions (`VoltAgent/awesome-design-md` @ `fcc7028493`, MIT), enforced without external hooks or build dependencies.

## 1. Visual Theme & Palette Tokens

Exact CSS tokens from [docs/index.html](docs/index.html) and [docs/command-center.html](docs/command-center.html):

| Token | Dark Forge (Default) | Warm Dawn (Light Mode) | Role |
|---|---|---|---|
| `--bg` | `#141016` | `#FBF3E4` | Canvas background |
| `--surface` | `#1E1820` | `#FFF8EB` | Primary panel background |
| `--surface-2` | `#29212A` | `#F4E2C3` | Card and interactive tile background |
| `--border` | `#4A3724` | `#D9B47A` | Hairline container and control borders |
| `--ink` | `#FFF6E3` | `#231814` | Primary readable foreground |
| `--mute` | `#CBB99B` | `#665041` | Secondary labels and metadata |
| `--gold` | `#D99B26` | `#A36B16` | Primary forge highlight and slider accent |
| `--gold-hi` | `#F3C15A` | `#8E5B16` | Heading, KPI value, and badge emphasis |
| `--bronze` | `#8E5B16` | `#8E5B16` | Topbar border and secondary metal trim |
| `--crimson` | `#C42429` | `#C42429` | Hero crest gradient start and active pill fill |
| `--jade` | `#52D18C` | `#2E8B57` | Passing metric fills and verified safety pills |

## 2. Typography & Numeric Hierarchy

- Use system UI sans (`system-ui, -apple-system, Segoe UI, Roboto, sans-serif`) for offline reliability with zero external font fetches.
- Minimum readable body and UI label size: `12px` (`11px` allowed only for compact KPI sub-labels).
- Apply `ui-monospace, SFMono-Regular, Menlo, monospace` with `font-variant-numeric: tabular-nums` to all scores, timestamps, commit SHAs, costs, and percent deltas.
- Keep copy visual-first (`plugin/skills/plain-voice/SKILL.md`): charts, tables, SVGs, or 3D widgets before prose; sentences under `30` words; zero em dashes (`U+2014`) or spaced en dashes.

## 3. Component & Layout Rules

| Pattern | Rule |
|---|---|
| Grid cadence | Responsive `repeat(auto-fit, minmax(220px, 1fr))` cards (`265px+` for quest/config tiles) |
| Elevation accent | `1.5px` bordered panels with a `3px` top linear crest bar (`--crimson` -> `--gold-hi` -> `--bronze`) |
| Offline first | Zero external CDNs inside committed `docs/` HTML pages (`docs/command-center.html`, `docs/index.html`) |
| Safe DOM rendering | Escape every dynamic string (`esc()`) and build safe text nodes; never use `eval()` or unsafe inner HTML interpolation |
| Interactive feedback | Capture async button refs before `await`; support `Enter` / `click` / pointer controls with clear active pill states |

## 4. Motion, 3D & Accessibility Gate

- Wrap all continuous transforms, pulse glow, and `<canvas>` 3D orbital ticks behind a toggleable motion guard (`motionOn`) respecting `@media (prefers-reduced-motion: reduce)`.
- Pair static fallback images (`docs/codysseus-hero.png`) and `<video controls playsinline muted loop>` elements so every visual stays legible with scripts or autoplay disabled.
- Pre-merge CSS checklist before landing any UI PR:
  1. Verify Dark Forge and Warm Dawn contrast (`>= 4.5:1` target for text over card surfaces).
  2. Test narrow mobile viewports (`375px`) for zero horizontal overflow.
  3. Confirm inline `<script>` passes `node --check` and contains zero hidden Unicode or `*_KEY` false-positive secret constants.
