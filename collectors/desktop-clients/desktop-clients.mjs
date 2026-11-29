// Desktop clients collector: portable rule sizing, cross-client parity,
// progressive SKILL.md budgets, and local multi-client telemetry readiness
// across Antigravity, OpenCode, Zed, Goose, Ollama, and Claude Desktop.
//
// Privacy: `local_telemetry_ready` runs in `local` mode only and checks store
// directory/database existence without reading session prompts or secret values.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { redact, useLib } from '../lib/engine.mjs';

export const area = 'desktop_clients';

const TARGETS = JSON.parse(fs.readFileSync(new URL('../../targets/desktop-clients.json', import.meta.url), 'utf8'));
export const metricIds = TARGETS.map((t) => t.id);

const RULE_FILES = ['AGENTS.md', 'GEMINI.md', 'CLAUDE.md', '.rules', '.goosehints'];
const SKILL_DIRS = ['plugin/skills', '.agents/skills', '.opencode/skills', '.claude/skills'];
const MAX_RULE_BYTES = 24000;
const MAX_RULE_LINES = 200;
const MAX_DESC_WORDS = 50;
const BLOCKED_HINTS = ['openai.com/api', 'api.openai.com', 'api.x.ai'];
const LOCAL_REASON = 'local desktop client stores live on the workstation; refreshed by --local';
const SRC = 'collectors/desktop-clients/desktop-clients.mjs';

function frontmatter(text) {
  const clean = text.replace(/^\uFEFF/, '');
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(clean);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^(\w+):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2].replace(/^['"]|['"]$/g, '').trim();
  }
  return out;
}

function collectSkills(root) {
  const seen = new Set();
  const rows = [];
  for (const dir of SKILL_DIRS) {
    const abs = path.join(root, dir);
    if (!fs.existsSync(abs)) continue;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      if (!ent.isDirectory() && !ent.isSymbolicLink()) continue;
      const skillMd = path.join(abs, ent.name, 'SKILL.md');
      if (!fs.existsSync(skillMd)) continue;
      const real = fs.realpathSync(skillMd);
      if (seen.has(real)) continue;
      seen.add(real);
      const text = fs.readFileSync(skillMd, 'utf8');
      const fm = frontmatter(text);
      const name = fm?.name || ent.name;
      const desc = fm?.description || '';
      const words = desc ? desc.trim().split(/\s+/).filter(Boolean).length : 0;
      rows.push({
        file: path.relative(root, skillMd),
        name,
        words,
        chars: name.length + desc.length,
      });
    }
  }
  return rows;
}

function brokenLinks(filePath, root, text) {
  const bad = [];
  const dir = path.dirname(filePath);
  for (const m of text.matchAll(/\[[^\]]+\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
    const target = m[1];
    if (/^[a-z]+:/i.test(target) || target.startsWith('/')) continue;
    const resolved = path.resolve(dir, target);
    if (!resolved.startsWith(path.resolve(root)) || !fs.existsSync(resolved)) {
      bad.push(target);
    }
  }
  return bad;
}

function clientTelemetryProbe(home) {
  const probes = [
    { app: 'Antigravity', marker: path.join(home, '.gemini'), store: path.join(home, '.gemini', 'antigravity', 'brain') },
    { app: 'OpenCode', marker: path.join(home, '.local', 'share', 'opencode'), store: path.join(home, '.local', 'share', 'opencode', 'opencode.db') },
    { app: 'Zed', marker: path.join(home, 'Library', 'Application Support', 'Zed'), store: path.join(home, 'Library', 'Application Support', 'Zed', 'db') },
    { app: 'Goose', marker: path.join(home, '.local', 'share', 'goose'), store: path.join(home, '.local', 'share', 'goose', 'sessions', 'sessions.db') },
    { app: 'Ollama', marker: path.join(home, '.ollama'), store: path.join(home, '.ollama') },
    { app: 'Claude Desktop', marker: path.join(home, '.claude'), store: path.join(home, '.claude', 'projects') },
  ];
  const installed = probes.filter((p) => fs.existsSync(p.marker));
  if (!installed.length) return { installed: 0, ready: 0, pct: 100 };
  const ready = installed.filter((p) => fs.existsSync(p.store)).length;
  return {
    installed: installed.length,
    ready,
    pct: Math.round((ready / installed.length) * 100),
    apps: installed.map((p) => `${p.app}:${fs.existsSync(p.store) ? 'ok' : 'missing'}`),
  };
}

export async function collect(opts = {}) {
  useLib(opts.lib);
  const res = await gather(opts);
  return typeof redact === 'function' ? redact(res, opts.home) : res;
}

async function gather({ root = '.', mode = 'ci', home = os.homedir() } = {}) {
  const absRoot = path.resolve(root);
  const rules = RULE_FILES.map((name) => {
    const abs = path.join(absRoot, name);
    if (!fs.existsSync(abs)) return null;
    const raw = fs.readFileSync(abs);
    const text = raw.toString('utf8');
    const lines = text.split(/\r?\n/).length;
    return { name, abs, bytes: raw.length, lines, text };
  }).filter(Boolean);

  const withinCap = rules.filter((r) => r.bytes <= MAX_RULE_BYTES && r.lines <= MAX_RULE_LINES).length;
  const rulePct = rules.length ? Math.round((withinCap / rules.length) * 100) : 0;
  const maxKb = rules.length ? Number((Math.max(...rules.map((r) => r.bytes)) / 1000).toFixed(1)) : 0;

  const skills = collectSkills(absRoot);
  const progressiveOk = skills.filter((s) => s.words > 0 && s.words <= MAX_DESC_WORDS).length;
  const progressivePct = skills.length ? Math.round((progressiveOk / skills.length) * 100) : 0;
  const skillTokens = Math.round(skills.reduce((sum, s) => sum + s.chars, 0) / 4);

  const agents = rules.find((r) => r.name === 'AGENTS.md');
  const checks = [
    Boolean(agents),
    skills.length > 0,
    agents ? brokenLinks(agents.abs, absRoot, agents.text).length === 0 : false,
    !rules.some((r) => BLOCKED_HINTS.some((b) => r.text.toLowerCase().includes(b))),
  ];
  const syncPct = Math.round((checks.filter(Boolean).length / checks.length) * 100);

  let localMetric;
  if (mode !== 'local') {
    localMetric = { could_not_check: LOCAL_REASON, source: SRC };
  } else {
    const probe = clientTelemetryProbe(home);
    localMetric = { value: probe.pct, source: SRC, detail: probe.apps ?? ['no desktop clients installed'] };
  }

  return {
    'desktop_clients.rule_files_within_cap': { value: rulePct, source: SRC },
    'desktop_clients.cross_client_sync': { value: syncPct, source: SRC },
    'desktop_clients.progressive_skill_share': { value: progressivePct, source: SRC },
    'desktop_clients.local_telemetry_ready': localMetric,
    'desktop_clients.always_on_skill_tokens': { value: skillTokens, source: SRC },
    'desktop_clients.rule_file_max_kb': { value: maxKb, source: SRC },
  };
}
