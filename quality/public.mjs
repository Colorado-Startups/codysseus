// The public pages' configs: quality/config.json with every metric that needs local files dropped, so the pages
// CI uploads never show, count or list one (pages.yml). The owner, 2026-11-12: the metrics of this Mac's
// Claude session are personal and never shown in public.
//
//   node quality/public.mjs [--root DIR]
//
// Writes, under DIR (default the current folder):
//   quality/public/config.json   quality/config.json, its targets, data, history and out under quality/public
//   quality/public/targets/      each targets file as written, with "drop": true on each needs "local-files" entry
//                                but an id quality/public-params.json names, which reads repo files only (needs
//                                none); its drop list goes to repo-drops.json
//   quality/public/process.json  quality/process/config.json, the Process page's, when there is one: each
//                                { "use": id } map that names one of the pack's own (maps/<id>.json) written out
//                                in full, since CI reads no pack by path; in each map, each step whose metric is
//                                dropped left out, and a map with no step left out too. Its quality config is the public one,
//                                so each step reads the public run, and its page goes to the same dist.
// A dropped entry's params still count, and a collector whose every metric is dropped does not run (Git Crafter
// quality/CONFIG.md, Overrides). The engine has no filter by needs at v6.0.0, so the drop is chosen here, by
// needs, never by a list that a new metric could miss. A --local run reads quality/config.json, the full page,
// and is never uploaded.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const PUBLIC = 'quality/public';
export const LOCAL = 'quality/data/local-config';

// The ids that go public from repo files alone, and the params they read them with (quality/public-params.json).
export const NO_PUBLIC = { ids: [], params: {} };
export const DROPS = 'repo-drops.json';
export const readPublicParams = (root) => {
  const file = join(root, 'quality/public-params.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : NO_PUBLIC;
};

// One targets file for public or local-config use: merges pub.repo_params by id; when local is false, sets
// pub.ids to needs "none" (with pub.params) and marks every other needs "local-files" entry drop: true.
export const publicTargets = (list, pub = NO_PUBLIC, { local = false } = {}) => {
  const scoped = !local && list.some((d) => pub.ids.includes(d.id));
  return list.map((def) => {
    const base = scoped && def.params ? { ...def, params: { ...def.params, ...pub.params } } : def;
    const repoExtra = pub.repo_params?.[def.id];
    const out = repoExtra ? { ...base, params: { ...(base.params ?? {}), ...repoExtra } } : base;
    if (!local && pub.ids.includes(def.id)) return { ...out, needs: 'none' };
    return !local && def.needs === 'local-files' ? { ...out, drop: true } : out;
  });
};

// The public config: the repo's own, its targets, ideals, data, history and out under PUBLIC. A tab of the repo's
// own with no metric left is left out, with its ideal; a Git Crafter tab id is the engine's, kept as written. Git
// Crafter from v7.0.1 accepts a dropped metric on a tab the config leaves out (#116).
export const publicConfig = (config, liveTabs = null, base = PUBLIC) => ({
  ...config,
  ...(liveTabs && config.tabs ? { tabs: config.tabs.filter((t) => !Array.isArray(t) || liveTabs.has(t[0])) } : {}),
  ...(config.ideals ? { ideals: base === PUBLIC ? `${base}/ideals` : config.ideals } : {}),
  comment: `Written by quality/public.mjs from quality/config.json${base === PUBLIC ? ': each metric that needs local files is dropped' : ' for --local runs with repo_params and params_for'}. Never edit; rerun it.`,
  targets: `${base}/targets`,
  data: base === PUBLIC ? `${base}/data` : (config.data ?? 'quality/data'),
  history: base === PUBLIC ? `${base}/history` : (config.history ?? 'quality/history'),
  out: base === PUBLIC ? `${base}/dist` : (config.out ?? 'quality/dist'),
});

// The pack's own maps (maps/<id>.json), by id.
function packMaps(root) {
  const dir = join(root, 'maps');
  if (!existsSync(dir)) return {};
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => [f.replace(/\.json$/, ''), JSON.parse(readFileSync(join(dir, f), 'utf8'))]));
}

// One map entry with each step whose metric is dropped left out, a pack map's { use } written out in full
// first; null when no step is left. A Git Crafter library map's { use } is kept as written: its steps read
// template metrics, which this file never drops.
function publicMap(entry, maps, dropped) {
  const own = entry && 'use' in entry ? maps[entry.use] : entry;
  if (!own) return entry;
  const extra = 'use' in entry ? Object.keys(entry).filter((k) => k !== 'use' && k !== 'comment') : [];
  if (extra.length) throw new Error(`quality/process/config.json map use "${entry.use}": a pack map is named by use alone; change maps/${entry.use}.json, not ${extra.join(', ')}`);
  const steps = (own.steps ?? []).filter((s) => !dropped.has(s.metric));
  if (!steps.length) return null;
  const kept = new Set(steps.map((s) => s.id));
  return { ...own, ...(own.critical_path ? { critical_path: own.critical_path.filter((id) => kept.has(id)) } : {}), steps };
}

// The public Process config: the repo's own, its maps as publicMap leaves them, read from the public run.
export function publicProcess(config, maps, dropped) {
  const kept = (config.maps ?? []).map((m) => publicMap(m, maps, dropped)).filter(Boolean);
  return {
    ...config,
    comment: `Written by quality/public.mjs from quality/process/config.json: each pack map in full, each step whose metric needs local files left out. Never edit; rerun it.`,
    docs: { ...config.docs, maps: kept.length ? `${PUBLIC}/process.json` : null },
    maps: kept,
    quality_config: `${PUBLIC}/config.json`,
    data: `${PUBLIC}/process/org.json`,
    history: null,
    out: `${PUBLIC}/dist`,
  };
}

const json = (v) => `${JSON.stringify(v, null, 2)}\n`;

function writeTargetTree(root = '.', base = PUBLIC, { local = false } = {}) {
  const config = JSON.parse(readFileSync(join(root, 'quality/config.json'), 'utf8'));
  const from = join(root, config.targets ?? 'quality/targets');
  const out = join(root, base);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'targets'), { recursive: true });
  const dropped = [];
  const pub = readPublicParams(root);
  const liveTabs = new Set();
  for (const file of readdirSync(from).filter((f) => f.endsWith('.json')).sort()) {
    const list = publicTargets(JSON.parse(readFileSync(join(from, file), 'utf8')), pub, { local });
    dropped.push(...list.filter((d) => d.drop === true && d.needs === 'local-files').map((d) => d.id));
    for (const d of list) if (d.drop !== true && d.tab) liveTabs.add(d.tab);
    writeFileSync(join(out, 'targets', file), json(list));
  }
  if (!local) {
    const ownTabs = new Set((config.tabs ?? []).filter(Array.isArray).map(([id]) => id));
    if (config.ideals && existsSync(join(root, config.ideals))) {
      mkdirSync(join(out, 'ideals'), { recursive: true });
      for (const f of readdirSync(join(root, config.ideals)).filter((f) => f.endsWith('.json'))) {
        const tab = f.replace(/\.json$/, '');
        if (!ownTabs.has(tab) || liveTabs.has(tab)) writeFileSync(join(out, 'ideals', f), readFileSync(join(root, config.ideals, f)));
      }
    }
  }
  const overrides = [
    ...(pub.drop ?? []).map((id) => ({ id, drop: true })),
    ...Object.entries(pub.params_for ?? {}).map(([id, params]) => ({ id, params })),
    ...(pub.overrides ?? []),
  ];
  if (overrides.length) writeFileSync(join(out, 'targets', DROPS), json(overrides));
  writeFileSync(join(out, 'config.json'), json(publicConfig(config, local ? null : liveTabs, base)));
  if (!local) {
    const processFile = join(root, 'quality/process/config.json');
    if (existsSync(processFile)) writeFileSync(join(out, 'process.json'), json(publicProcess(JSON.parse(readFileSync(processFile, 'utf8')), packMaps(root), new Set(dropped))));
  }
  return dropped;
}

// Writes PUBLIC under root afresh; returns the ids it dropped.
export const writePublic = (root = '.') => writeTargetTree(root, PUBLIC, { local: false });

// Writes LOCAL config and targets (keeping local-files metrics + applying repo_params/params_for) under gitignored data/.
export const writeLocal = (root = '.') => writeTargetTree(root, LOCAL, { local: true });

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  let root = '.';
  let local = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--local') local = true;
    else if (args[i] === '--root' && args[i + 1]) root = args[++i];
    else {
      console.error('usage: node quality/public.mjs [--local] [--root DIR]');
      process.exit(2);
    }
  }
  if (local) {
    writeLocal(root);
    console.log(`local: wrote ${LOCAL}/config.json and targets with repo_params and params_for`);
  } else {
    console.log(`public: ${writePublic(root).length} metrics that need local files dropped, wrote ${PUBLIC}/config.json, targets and process.json`);
  }
}
