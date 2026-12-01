// Validates the Antigravity PreToolUse safety-guard starter template cleanly without mutating user config.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HOOKS_FILE = join(ROOT, 'adapters', 'antigravity', 'hooks.json');
const SCRIPT_FILE = join(ROOT, 'adapters', 'antigravity', 'scripts', 'safety_guard.py');
const README_FILE = join(ROOT, 'adapters', 'antigravity', 'README.md');

test('antigravity safety_guard: --self-test passes all cases cleanly', () => {
  const out = execFileSync('python3', ['-I', SCRIPT_FILE, '--self-test'], { encoding: 'utf8' });
  assert.match(out, /\b19\/19 ok\b/);
});

test('antigravity hooks.json: wires safety_guard.py across file and command tools with no personal paths or em dashes', () => {
  const hooksRaw = readFileSync(HOOKS_FILE, 'utf8');
  const scriptRaw = readFileSync(SCRIPT_FILE, 'utf8');
  const readmeRaw = readFileSync(README_FILE, 'utf8');
  const parsed = JSON.parse(hooksRaw);
  const entry = parsed['codysseus-safety-guard']?.PreToolUse?.[0];
  assert.equal(entry?.matcher, 'run_command|read_file|write_file|edit_file');
  assert.equal(entry?.hooks?.[0]?.command, 'python3 -I ./scripts/safety_guard.py');
  const homeRe = new RegExp(`/${['Users', 'soulcraft'].join('/')}`, 'i');
  for (const text of [hooksRaw, scriptRaw, readmeRaw]) {
    assert.ok(!text.includes('\u2014'), 'no em dash');
    assert.doesNotMatch(text, homeRe);
  }
});
