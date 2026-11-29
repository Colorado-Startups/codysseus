import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { loadTargets } from '../lib/engine.mjs';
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
  assert.equal(metricIds.length, 7);
  const defs = loadTargets(fileURLToPath(new URL('../../targets', import.meta.url)));
  for (const id of metricIds) assert.ok(defs.some((d) => d.id === id), id);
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
  assert.ok(out['desktop_clients.browser_mcp_ready'].could_not_check);
  assert.equal(out['desktop_clients.browser_mcp_ready'].value, undefined);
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

test('desktop-clients: browser_mcp_ready checks installed MCP hosts without leaking secrets or home paths', async () => {
  const repo = makeRepo();
  const home = mkdtempSync(join(tmpdir(), 'dc-mcp-'));
  mkdirSync(join(home, '.gemini', 'config'), { recursive: true });
  writeFileSync(
    join(home, '.gemini', 'config', 'mcp_config.json'),
    JSON.stringify({
      mcpServers: {
        'chrome-devtools': { command: 'npx', args: ['-y', 'chrome-devtools-mcp@latest', '--autoConnect'], env: { FAKE_CRED: 'do-not-leak-value' } },
      },
    })
  );
  mkdirSync(join(home, 'Library', 'Application Support', 'Claude'), { recursive: true });
  writeFileSync(
    join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json'),
    JSON.stringify({
      mcpServers: {
        browser: { command: 'npx', args: ['-y', 'chrome-devtools-mcp@latest', '--browserUrl=http://127.0.0.1:9222'] },
      },
    })
  );
  mkdirSync(join(home, '.config', 'opencode'), { recursive: true });
  writeFileSync(join(home, '.config', 'opencode', 'opencode.json'), JSON.stringify({ mcp: { git: { command: 'git' } } }));
  mkdirSync(join(home, '.config', 'zed'), { recursive: true });
  writeFileSync(
    join(home, '.config', 'zed', 'settings.json'),
    `// Zed JSONC settings with loopback comment\n{\n  "context_servers": {\n    "chrome-devtools": { "command": { "path": "npx", "args": ["-y", "chrome-devtools-mcp@latest"] }, },\n  },\n}\n`
  );
  mkdirSync(join(home, '.config', 'goose'), { recursive: true });
  writeFileSync(
    join(home, '.config', 'goose', 'config.yaml'),
    'extensions:\n  disabled-browser:\n    enabled: false\n    cmd: npx\n    args: ["-y", "chrome-devtools-mcp@latest"]\n  custom-web:\n    enabled: true\n    cmd: npx\n    args:\n      - -y\n      - chrome-devtools-mcp@latest\n    envs:\n      SECRET_HOST: ignored\nother_section:\n  note: chrome-devtools-mcp\n'
  );

  const out = await collect({ root: repo, mode: 'local', home });
  const m = out['desktop_clients.browser_mcp_ready'];
  assert.equal(m.value, 80);
  assert.deepEqual(m.detail, ['Antigravity:ok', 'Claude Desktop:ok', 'OpenCode:missing', 'Zed:ok', 'Goose:ok']);
  const dump = JSON.stringify(out);
  assert.ok(!dump.includes(home));
  assert.ok(!dump.includes('do-not-leak-value'));
});

test('desktop-clients: browser_mcp_ready supports OpenCode command arrays and ignores disabled Goose/non-extensions YAML', async () => {
  const repo = makeRepo();
  const home = mkdtempSync(join(tmpdir(), 'dc-arr-'));
  mkdirSync(join(home, '.config', 'opencode'), { recursive: true });
  writeFileSync(
    join(home, '.config', 'opencode', 'opencode.json'),
    JSON.stringify({ mcp: { web: { type: 'local', command: ['npx', '-y', 'chrome-devtools-mcp@latest', '--autoConnect'] } } })
  );
  mkdirSync(join(home, '.config', 'goose'), { recursive: true });
  writeFileSync(
    join(home, '.config', 'goose', 'config.yaml'),
    'notes:\n  cmd: chrome-devtools-mcp\nextensions:\n  browser-off:\n    enabled: false\n    cmd: npx\n    args: ["chrome-devtools-mcp@latest"]\n  envs-only:\n    cmd: echo\n    envs:\n      chrome-devtools-mcp: ignored\n'
  );
  const out = await collect({ root: repo, mode: 'local', home });
  assert.equal(out['desktop_clients.browser_mcp_ready'].value, 50);
  assert.deepEqual(out['desktop_clients.browser_mcp_ready'].detail, ['OpenCode:ok', 'Goose:missing']);
});

test('desktop-clients: browser_mcp_ready skips empty homes and ignores malformed or disabled MCP configs', async () => {
  const repo = makeRepo();
  const emptyHome = mkdtempSync(join(tmpdir(), 'dc-empty-'));
  const emptyOut = await collect({ root: repo, mode: 'local', home: emptyHome });
  assert.match(emptyOut['desktop_clients.browser_mcp_ready'].could_not_check, /no desktop MCP host installed/);

  const badHome = mkdtempSync(join(tmpdir(), 'dc-bad-'));
  mkdirSync(join(badHome, '.gemini', 'config'), { recursive: true });
  writeFileSync(join(badHome, '.gemini', 'config', 'mcp_config.json'), '{not-valid-json');
  mkdirSync(join(badHome, '.config', 'opencode'), { recursive: true });
  writeFileSync(
    join(badHome, '.config', 'opencode', 'opencode.json'),
    JSON.stringify({ mcp: { 'chrome-devtools': { command: 'npx', args: ['chrome-devtools-mcp'], disabled: true } } })
  );
  const badOut = await collect({ root: repo, mode: 'local', home: badHome });
  assert.equal(badOut['desktop_clients.browser_mcp_ready'].value, 0);
  assert.deepEqual(badOut['desktop_clients.browser_mcp_ready'].detail, ['Antigravity:missing', 'OpenCode:missing']);
});
