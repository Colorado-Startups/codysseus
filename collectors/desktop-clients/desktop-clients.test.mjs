import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { area, collect, metricIds } from './desktop-clients.mjs';

function makeRepo({ agentsText = '# Agents\n\nFollow portable checks.\n', claudeText = '# Claude\n\nSee [AGENTS](AGENTS.md).\n', desc = 'Compact progressive skill for desktop coding workflows.' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'dc-repo-'));
  writeFileSync(join(dir, 'AGENTS.md'), agentsText);
  writeFileSync(join(dir, 'CLAUDE.md'), claudeText);
  mkdirSync(join(dir, 'plugin', 'skills', 'plan'), { recursive: true });
  writeFileSync(
    join(dir, 'plugin', 'skills', 'plan', 'SKILL.md'),
    `---\nname: plan\ndescription: ${desc}\n---\n\n# Plan\n`
  );
  return dir;
}

test('desktop-clients: exports area and every target metric id', () => {
  assert.equal(area, 'desktop_clients');
  assert.equal(metricIds.length, 6);
});

test('desktop-clients: ci mode scores all repo metrics and defers local_telemetry_ready safely', async () => {
  const repo = makeRepo();
  const out = await collect({ root: repo, mode: 'ci' });
  assert.equal(out['desktop_clients.rule_files_within_cap'].value, 100);
  assert.equal(out['desktop_clients.cross_client_sync'].value, 100);
  assert.equal(out['desktop_clients.progressive_skill_share'].value, 100);
  assert.ok(out['desktop_clients.always_on_skill_tokens'].value < 500);
  assert.ok(out['desktop_clients.rule_file_max_kb'].value <= 24);
  assert.ok(out['desktop_clients.local_telemetry_ready'].could_not_check);
  assert.equal(out['desktop_clients.local_telemetry_ready'].value, undefined);
});

test('desktop-clients: flags oversized rules, long skill descriptions, and broken AGENTS links', async () => {
  const longText = Array.from({ length: 220 }, (_, i) => `Rule line ${i + 1}`).join('\n');
  const longDesc = Array.from({ length: 55 }, (_, i) => `word${i}`).join(' ');
  const repo = makeRepo({
    agentsText: `# Agents\n\n[Missing](nope/missing.md)\n${longText}`,
    desc: longDesc,
  });
  const out = await collect({ root: repo, mode: 'ci' });
  assert.equal(out['desktop_clients.rule_files_within_cap'].value, 50);
  assert.equal(out['desktop_clients.cross_client_sync'].value, 75);
  assert.equal(out['desktop_clients.progressive_skill_share'].value, 0);
});

test('desktop-clients: local mode probes installed desktop client stores cleanly without leaking home path', async () => {
  const repo = makeRepo();
  const home = mkdtempSync(join(tmpdir(), 'dc-home-'));
  mkdirSync(join(home, '.gemini', 'antigravity', 'brain'), { recursive: true });
  mkdirSync(join(home, '.local', 'share', 'opencode'), { recursive: true });
  writeFileSync(join(home, '.local', 'share', 'opencode', 'opencode.db'), '');
  mkdirSync(join(home, '.ollama'), { recursive: true });
  mkdirSync(join(home, '.claude', 'projects'), { recursive: true });

  const out = await collect({ root: repo, mode: 'local', home });
  const m = out['desktop_clients.local_telemetry_ready'];
  assert.equal(m.value, 100);
  assert.ok(m.detail.includes('Antigravity:ok'));
  assert.ok(m.detail.includes('OpenCode:ok'));
  assert.ok(m.detail.includes('Ollama:ok'));
  assert.ok(m.detail.includes('Claude Desktop:ok'));
  assert.ok(!JSON.stringify(out).includes(home));
});
