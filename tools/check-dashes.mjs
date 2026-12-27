#!/usr/bin/env node
// Fail on Unicode em dashes or spaced en dashes in tracked text files.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['.git', 'node_modules', 'dist', 'target', 'generated', '__pycache__']);
const EXTS = new Set([
  '.md', '.mjs', '.js', '.ts', '.mts', '.json', '.jsonc',
  '.yml', '.yaml', '.txt', '.sh', '.html', '.css', '.xml',
]);
const SPECIAL_NAMES = new Set(['LICENSE', 'NOTICE']);
const EM_DASH = '\u2014';
const SPACED_EN_DASH = ' \u2013 ';

export function findDashIssues(content) {
  const issues = [];
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (line.includes(EM_DASH)) {
      issues.push({ line: i + 1, kind: 'em-dash' });
    }
    if (line.includes(SPACED_EN_DASH)) {
      issues.push({ line: i + 1, kind: 'spaced-en-dash' });
    }
  }
  return issues;
}

function isTextFile(relPath) {
  const base = path.basename(relPath);
  return EXTS.has(path.extname(base)) || SPECIAL_NAMES.has(base);
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (entry.isFile()) {
      const rel = path.relative(ROOT, full);
      if (isTextFile(rel)) out.push(rel);
    }
  }
  return out;
}

function listTrackedFiles() {
  try {
    const raw = execFileSync('git', ['ls-files', '-z'], {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return raw.split('\0').filter((entry) => entry.length > 0 && isTextFile(entry));
  } catch {
    return walk(ROOT);
  }
}

function runSelfTest() {
  const emHits = findDashIssues(`hello ${EM_DASH} world`);
  assert.deepEqual(emHits, [{ line: 1, kind: 'em-dash' }]);

  const enHits = findDashIssues(`hello${SPACED_EN_DASH}world`);
  assert.deepEqual(enHits, [{ line: 1, kind: 'spaced-en-dash' }]);

  const cleanHits = findDashIssues('plain-hyphen -- double-hyphen and 2024\u20132026');
  assert.deepEqual(cleanHits, []);

  process.stdout.write('check-dashes: self-test passed\n');
  return 0;
}

function scanRepo() {
  const hits = [];
  for (const rel of listTrackedFiles()) {
    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) continue;
    const content = fs.readFileSync(full, 'utf8');
    for (const issue of findDashIssues(content)) {
      hits.push(`${rel}:${issue.line} (${issue.kind})`);
    }
  }
  if (hits.length > 0) {
    process.stderr.write(`Dash check failed: ${hits.join(', ')}\n`);
    return 1;
  }
  process.stdout.write('check-dashes: 0 finding(s)\n');
  return 0;
}

function main(argv) {
  if (argv.length === 0) return scanRepo();
  if (argv.length === 1 && argv[0] === '--self-test') return runSelfTest();
  process.stderr.write('Usage: node tools/check-dashes.mjs [--self-test]\n');
  return 2;
}

const isEntrypoint = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  process.exitCode = main(process.argv.slice(2));
}
