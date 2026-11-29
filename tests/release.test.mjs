import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

test('release: VERSION is one semantic version', () => {
  assert.match(read('VERSION').trim(), /^\d+\.\d+\.\d+$/);
});

test('release: the workflow runs on a VERSION change, writes only in its job, and uses no secret but the workflow token', () => {
  const w = read('.github/workflows/release.yml');
  assert.match(w, /paths: \[VERSION\]/);
  assert.match(w, /^permissions:\n {2}contents: read/m);
  assert.equal([...w.matchAll(/\bsecrets\./g)].length, 0);
  assert.match(w, /already released/);
});

test('release: the version is checked as a regex and only main can release', () => {
  const w = read('.github/workflows/release.yml');
  assert.match(w, /grep -Eqx '\[0-9\]\+\\\.\[0-9\]\+\\\.\[0-9\]\+'/);
  assert.match(w, /if: github\.ref == 'refs\/heads\/main'/);
});

test('pages: issue sync links Git Crafter at the pages pin, runs only on main, and loads quality/config.json issue_sync', () => {
  const pages = read('.github/workflows/pages.yml');
  const pagesPin = /SoulCraft-Org\/git-crafter\/actions\/pages@([0-9a-f]{40})/.exec(pages)?.[1];
  assert.ok(pagesPin, 'pages action SHA');
  const syncPin = /repository:\s*SoulCraft-Org\/git-crafter\n\s+ref:\s*([0-9a-f]{40})/.exec(pages)?.[1];
  assert.equal(syncPin, pagesPin, 'sync checkout matches actions/pages pin');
  assert.match(pages, /name:\s*quality-data\n\s+path:\s*quality\/public\/data\/latest\.json/);
  assert.match(pages, /public\.mjs[\s\S]*download-artifact@[\s\S]*sync-issues\.mjs\s+--config\s+quality\/public\/config\.json/);
  const cfg = JSON.parse(read('quality/config.json'));
  assert.equal(cfg.issue_sync?.project, 12);
  assert.equal(cfg.issue_sync?.label, 'quality');
  assert.ok(Array.isArray(cfg.issue_sync?.quick) && cfg.issue_sync.quick.length > 0);
});
