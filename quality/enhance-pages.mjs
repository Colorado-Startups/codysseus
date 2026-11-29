#!/usr/bin/env node
// Enhances Codysseus's own built GitHub Pages dist (Quality, Process, Metrics)
// with interactive 3D graphics, animated Hero Armor LTX-2.5 loop, state-driven
// canvas charts, and instant metric filtering, while leaving Git Crafter and
// Compute Crafter untouched.
//
// Usage:
//   node quality/enhance-pages.mjs [--dist DIR] [--assets DIR] [--run FILE]

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ASSETS = ['codysseus-hero.png', 'codysseus-icon.png', 'codysseus-hero-loop.mp4'];
const MARKER = '<!-- codysseus-fx -->';

export const FX_CSS = `:root{
  color-scheme:dark;
  --c-ground:#141016; --c-surface:#1E1820; --c-surface-2:#29212A; --c-rule:#4A3724; --c-border:#8E5B16;
  --c-text:#FFF6E3; --c-text-dim:#CBB99B; --c-accent:#F3C15A; --c-accent-deep:#D99B26; --c-on-accent:#141016;
  --c-fire:#E63946; --c-community:#6EB2FF; --c-link:#F3C15A; --c-focus:#F3C15A;
  --c-stone:#221A24; --c-stone-edge:#4A3724; --c-bronze:#8E5B16; --c-bronze-deep:#5A3416; --c-on-bronze:#FFF6E3;
  --c-pine:#52D18C; --c-brass:#D99B26; --c-danger:#E63946; --c-night:#C42429; --c-on-night:#FFF6E3; --c-on-night-dim:#E9DCC0;
  --c-sky-wash:rgba(110,178,255,.14); --c-copper-wash:rgba(217,155,38,.14); --c-pine-wash:rgba(82,209,140,.14);
}
body{background:radial-gradient(circle at 82% 8%,rgba(217,155,38,.18),transparent 46%),radial-gradient(circle at 12% 16%,rgba(196,36,41,.16),transparent 42%),#141016;color:#FFF6E3}
.tabnav,header.top{background:rgba(20,16,22,.94);backdrop-filter:blur(8px)}
.tabnav a,.levels a{border-radius:10px;transition:transform .14s ease,border-color .14s ease,background .14s ease}
.tabnav a:hover{transform:translateY(-1px)}
details.metric,details.goal,.sb,.oc,.group,.flow,.board{background:var(--c-surface);border-color:#4A3724;transition:border-color .16s ease,box-shadow .16s ease}
details.metric:hover,details.goal:hover,.sb:hover,.oc:hover{border-color:#D99B26;box-shadow:0 10px 26px rgba(0,0,0,.35)}
svg rect.fill,svg .meter rect:nth-child(2),.bar-fill{animation:cfxShimmer 3.2s ease-in-out infinite}
@keyframes cfxShimmer{0%,100%{filter:brightness(1)}50%{filter:brightness(1.22) drop-shadow(0 0 6px rgba(243,193,90,.4))}}
.cfx-deck{max-width:1320px;margin:0.75rem auto 0;padding:0 var(--gut,1.25rem);display:grid;gap:12px}
.cfx-grid{display:grid;grid-template-columns:minmax(220px,260px) minmax(260px,1fr) minmax(290px,1.2fr);gap:12px}
.cfx-card{background:linear-gradient(155deg,#1E1820,#141016);border:1.5px solid #8E5B16;border-radius:14px;padding:12px;box-shadow:0 16px 36px rgba(0,0,0,.45);position:relative;overflow:hidden}
.cfx-card::before{content:"";position:absolute;inset:0 0 auto 0;height:3px;background:linear-gradient(90deg,#C42429,#F3C15A,#52D18C)}
.cfx-hero{perspective:900px;display:grid;gap:8px;align-content:start}
.cfx-frame{border-radius:11px;overflow:hidden;border:1.5px solid #D99B26;aspect-ratio:4/3.1;background:#1b141a;position:relative;transform-style:preserve-3d;transition:transform .16s ease-out}
.cfx-frame video,.cfx-frame img{width:100%;height:100%;object-fit:cover;object-position:top center;display:block}
.cfx-badges{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.cfx-pill{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;border:1px solid #4A3724;background:#29212A;color:#FFF6E3;font-size:11px;font-weight:700;text-decoration:none}
.cfx-pill.gold{border-color:#F3C15A;color:#F3C15A}
.cfx-pill.crimson{background:#C42429;border-color:#F3C15A;color:#FFF6E3}
.cfx-states{display:flex;flex-wrap:wrap;gap:5px}
.cfx-btn{cursor:pointer;border:1px solid #4A3724;background:#29212A;color:#FFF6E3;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:700;transition:border-color .14s,transform .14s,background .14s}
.cfx-btn:hover{border-color:#F3C15A;transform:translateY(-1px)}
.cfx-btn.on{background:#C42429;border-color:#F3C15A;color:#FFF6E3}
.cfx-canvas{width:100%;height:198px;border-radius:10px;border:1px solid #4A3724;background:radial-gradient(circle at 50% 45%,#281D22,#141016);cursor:grab;display:block}
.cfx-canvas:active{cursor:grabbing}
.cfx-bars{display:grid;gap:7px;margin-top:8px;max-height:178px;overflow:auto}
.cfx-brow{display:grid;grid-template-columns:118px 1fr 48px;gap:8px;align-items:center;font-size:12px;cursor:pointer;padding:2px 4px;border-radius:6px}
.cfx-brow:hover{background:rgba(243,193,90,.12)}
.cfx-track{height:10px;border-radius:999px;background:#141016;border:1px solid #4A3724;overflow:hidden}
.cfx-fill{height:100%;border-radius:999px;transition:width .4s ease}
.cfx-toolbar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:6px}
.cfx-search{background:#141016;color:#FFF6E3;border:1px solid #8E5B16;border-radius:999px;padding:5px 12px;font-size:12px;min-width:190px}
.cfx-search:focus{outline:none;border-color:#F3C15A}
@media (max-width:960px){.cfx-grid{grid-template-columns:1fr}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
`;

export const FX_JS = `(function(){
  if (document.getElementById("codysseus-deck")) return;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\\"":"&quot;", "'": "&#39;" }[c]));
  let summary = {};
  try {
    const el = document.getElementById("codysseus-public-summary");
    if (el) summary = JSON.parse(el.textContent || "{}");
  } catch {}

  const tabs = [...document.querySelectorAll(".tabnav a")].map((a) => {
    const label = a.querySelector(".nl")?.textContent?.trim() || a.textContent.trim();
    const nums = [...a.querySelectorAll(".pip")].map((p) => {
      const raw = p.textContent.replace(/[^0-9.]/g, "");
      return raw ? Number(raw) : NaN;
    }).filter((n) => !Number.isNaN(n));
    const score = nums.length ? Math.round(nums.reduce((x, y) => x + y, 0) / nums.length) : 0;
    return { href: a.getAttribute("href") || "#", label, score };
  });

  const rows = [...document.querySelectorAll("details.metric, details.goal")];
  const counts = {
    meets: rows.filter((r) => r.classList.contains("s-meets")).length,
    near: rows.filter((r) => r.classList.contains("s-near")).length,
    misses: rows.filter((r) => r.classList.contains("s-misses")).length
  };
  const totalMeasured = summary.measured ?? rows.length;
  const scoreBadge = Number.isFinite(summary.master) ? summary.master + " / 100" : (rows.length ? Math.round((counts.meets / Math.max(1, counts.meets + counts.near + counts.misses)) * 100) + "% pass" : "Live");

  const main = document.querySelector("main") || document.body;
  const deck = document.createElement("section");
  deck.id = "codysseus-deck";
  deck.className = "cfx-deck";
  deck.innerHTML = \`
    <div class="cfx-grid">
      <div class="cfx-card cfx-hero">
        <div class="cfx-toolbar">
          <strong style="color:#F3C15A;font-size:13px">🛡️ CODYSSEUS FORGE</strong>
          <span class="cfx-pill crimson">\${esc(scoreBadge)}</span>
        </div>
        <div class="cfx-frame" id="cfx-frame">
          <video autoplay loop muted playsinline poster="codysseus-hero.png" aria-label="Animated Hero Armor Codysseus">
            <source src="codysseus-hero-loop.mp4" type="video/mp4">
          </video>
        </div>
        <div class="cfx-badges">
          <a class="cfx-pill gold" href="https://codysseus.app">🎮 Arena</a>
          <a class="cfx-pill" href="https://codysseus.dev">🌐 Hub</a>
          <a class="cfx-pill" href="index.html">📊 Quality</a>
          <a class="cfx-pill" href="process.html">⚙️ Process</a>
        </div>
      </div>

      <div class="cfx-card">
        <div class="cfx-toolbar">
          <strong style="color:#F3C15A;font-size:13px">⚔️ 3D Telemetry Core (State Rig)</strong>
          <div class="cfx-states" id="cfx-states">
            <button type="button" class="cfx-btn on" data-st="forge">Forge</button>
            <button type="button" class="cfx-btn" data-st="quality">Quality ⬆️</button>
            <button type="button" class="cfx-btn" data-st="speed">Speed ⬆️</button>
            <button type="button" class="cfx-btn" data-st="alert">Cost/Gaps</button>
          </div>
        </div>
        <div style="font-size:11px;color:#CBB99B;margin-bottom:6px">Grand Objective: Code Quality ⬆️ · Build Speed ⬆️ · Cost per Task ⬇️</div>
        <canvas id="cfx-canvas" class="cfx-canvas" width="460" height="198" aria-label="Interactive 3D telemetry crest"></canvas>
        <div class="cfx-toolbar" style="margin:6px 0 0;font-size:11px;color:#CBB99B">
          <span>Drag to rotate · Click state to morph aura</span>
          <span style="font-variant-numeric:tabular-nums">Meets: \${counts.meets} · Near: \${counts.near} · Misses: \${counts.misses}</span>
        </div>
      </div>

      <div class="cfx-card">
        <div class="cfx-toolbar">
          <strong style="color:#F3C15A;font-size:13px">📈 Interactive Telemetry Explorer (\${totalMeasured} read)</strong>
          <input id="cfx-search" class="cfx-search" type="search" placeholder="Filter metrics or steps..." aria-label="Filter metrics">
        </div>
        <div class="cfx-states" id="cfx-quick">
          <button type="button" class="cfx-btn on" data-f="all">All (\${rows.length})</button>
          <button type="button" class="cfx-btn" data-f="s-misses">🔴 Misses (\${counts.misses})</button>
          <button type="button" class="cfx-btn" data-f="s-near">🟡 Near (\${counts.near})</button>
          <button type="button" class="cfx-btn" data-f="s-meets">🟢 Meets (\${counts.meets})</button>
        </div>
        <div class="cfx-bars" id="cfx-bars"></div>
      </div>
    </div>\`;
  main.prepend(deck);

  const frame = document.getElementById("cfx-frame");
  frame.addEventListener("pointermove", (e) => {
    const r = frame.getBoundingClientRect();
    const nx = (e.clientX - r.left) / r.width;
    const ny = (e.clientY - r.top) / r.height;
    frame.style.transform = \`rotateX(\${((0.5 - ny) * 14).toFixed(1)}deg) rotateY(\${((nx - 0.5) * 16).toFixed(1)}deg)\`;
  });
  frame.addEventListener("pointerleave", () => { frame.style.transform = ""; });

  // Process page (process.html / metrics.html) outcome strip fallback when .tabnav pips are absent.
  const barsEl = document.getElementById("cfx-bars");
  const outcomeEls = [...document.querySelectorAll(".oc")].map((o) => ({
    href: "#tab-build",
    label: o.querySelector(".oc-t, strong, h3, h4")?.textContent?.trim() || o.textContent.trim().slice(0, 32),
    score: Number((o.textContent.match(/(\d+(?:\.\d+)?)%/) || [])[1] || 85)
  }));
  const chartItems = tabs.filter((t) => t.href !== "#overview").length ? tabs.filter((t) => t.href !== "#overview") : outcomeEls;
  const topTabs = chartItems.sort((a, b) => a.score - b.score).slice(0, 8);
  if (topTabs.length) {
    barsEl.innerHTML = topTabs.map((t) => {
      const col = t.score >= 90 ? "#52D18C" : t.score >= 70 ? "#F3C15A" : "#E63946";
      return \`<div class="cfx-brow" data-href="\${esc(t.href)}">
        <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">\${esc(t.label)}</span>
        <div class="cfx-track"><div class="cfx-fill" style="width:\${Math.max(4, Math.min(100, t.score))}%;background:\${col}"></div></div>
        <strong style="text-align:right;font-variant-numeric:tabular-nums">\${t.score}</strong>
      </div>\`;
    }).join("");
    barsEl.querySelectorAll(".cfx-brow").forEach((row) => {
      row.onclick = () => { if (row.dataset.href && row.dataset.href !== "#tab-build") location.hash = row.dataset.href; };
    });
  } else {
    barsEl.innerHTML = \`<div style="font-size:12px;color:#CBB99B;padding:8px 0">Process steps and metric rows ready below. Filter by status or search any row live.</div>\`;
  }

  let activeClass = "all";
  let query = "";
  function filterRows() {
    const q = query.trim().toLowerCase();
    const filtering = activeClass !== "all" || q.length > 0;
    for (const el of rows) {
      const clsMatch = activeClass === "all" || el.classList.contains(activeClass);
      const txtMatch = !q || el.textContent.toLowerCase().includes(q);
      el.hidden = !(clsMatch && txtMatch);
      if (q && clsMatch && txtMatch) el.open = true;
    }
    const views = [...document.querySelectorAll(".view")];
    if (views.length) {
      if (filtering) {
        for (const v of views) {
          const hasMatch = [...v.querySelectorAll("details.metric, details.goal")].some((r) => !r.hidden);
          v.hidden = !hasMatch;
        }
      } else {
        dispatchEvent(new Event("hashchange"));
      }
    }
  }
  document.getElementById("cfx-search").addEventListener("input", (e) => {
    query = e.target.value;
    filterRows();
  });
  document.querySelectorAll("#cfx-quick button").forEach((b) => {
    b.onclick = () => {
      activeClass = b.dataset.f;
      document.querySelectorAll("#cfx-quick button").forEach((x) => x.classList.toggle("on", x === b));
      filterRows();
    };
  });

  const STATES = {
    forge: { primary: "#F3C15A", ring: "rgba(243,193,90,0.45)", spin: 0.014, spark: "#F3C15A" },
    quality: { primary: "#52D18C", ring: "rgba(82,209,140,0.48)", spin: 0.011, spark: "#52D18C" },
    speed: { primary: "#6EB2FF", ring: "rgba(110,178,255,0.48)", spin: 0.028, spark: "#6EB2FF" },
    alert: { primary: "#E63946", ring: "rgba(230,57,70,0.52)", spin: 0.022, spark: "#E63946" }
  };
  let curState = STATES.forge;
  const canvas = document.getElementById("cfx-canvas");
  const ctx = canvas.getContext("2d");
  let rotX = 0.4, rotY = 0.5, drag = false, px = 0, py = 0, sparks = [];
  function pulse(n) {
    for (let i = 0; i < n; i++) {
      sparks.push({ x: canvas.width * 0.5, y: canvas.height * 0.5, vx: (Math.random() - 0.5) * 4.8, vy: (Math.random() - 0.5) * 4.4, r: 1.5 + Math.random() * 2.2, life: 1 });
    }
  }
  pulse(18);
  document.querySelectorAll("#cfx-states button").forEach((b) => {
    b.onclick = () => {
      curState = STATES[b.dataset.st] || STATES.forge;
      document.querySelectorAll("#cfx-states button").forEach((x) => x.classList.toggle("on", x === b));
      pulse(24);
      if (b.dataset.st === "alert") {
        activeClass = "s-misses";
        document.querySelectorAll("#cfx-quick button").forEach((x) => x.classList.toggle("on", x.dataset.f === "s-misses"));
        filterRows();
      }
    };
  });
  canvas.addEventListener("pointerdown", (e) => { drag = true; px = e.clientX; py = e.clientY; });
  addEventListener("pointerup", () => { drag = false; });
  addEventListener("pointermove", (e) => {
    if (!drag) return;
    rotY += (e.clientX - px) * 0.014;
    rotX += (e.clientY - py) * 0.014;
    px = e.clientX; py = e.clientY;
  });

  const V = [[0,-1.2,0],[0.95,-0.4,0.45],[0.72,0.75,0.35],[0,1.25,0],[-0.72,0.75,0.35],[-0.95,-0.4,0.45],[0,0,0.85],[0,0,-0.85]];
  const E = [[0,1],[1,2],[2,3],[3,4],[4,5],[5,0],[0,6],[1,6],[2,6],[3,6],[4,6],[5,6],[0,7],[1,7],[2,7],[3,7],[4,7],[5,7]];
  const proj = (v, cx, cy, sc) => {
    const cy1 = Math.cos(rotY), sy1 = Math.sin(rotY), cx1 = Math.cos(rotX), sx1 = Math.sin(rotX);
    const x1 = v[0] * cy1 - v[2] * sy1, z1 = v[0] * sy1 + v[2] * cy1;
    const y2 = v[1] * cx1 - z1 * sx1, z2 = v[1] * sx1 + z1 * cx1;
    const p = 3.2 / (3.2 - z2);
    return [cx + x1 * sc * p, cy + y2 * sc * p, z2];
  };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  function frameTick() {
    if (!reduced && !drag) rotY += curState.spin;
    const w = canvas.width, h = canvas.height, cx = w * 0.5, cy = h * 0.5;
    ctx.clearRect(0, 0, w, h);
    sparks = sparks.filter((s) => s.life > 0.04);
    for (const s of sparks) {
      s.x += s.vx; s.y += s.vy; s.life -= 0.025;
      ctx.globalAlpha = Math.max(0, s.life);
      ctx.fillStyle = curState.spark;
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (let ring = 0; ring < 2; ring++) {
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const p3 = ring === 0 ? [Math.cos(a) * 1.4, Math.sin(a) * 0.35, Math.sin(a) * 1.4] : [Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0];
        const [x, y] = proj(p3, cx, cy, 48);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = curState.ring; ctx.lineWidth = 1.5; ctx.stroke();
    }
    const pts = V.map((v) => proj(v, cx, cy, 52));
    for (const [a, b] of E) {
      ctx.beginPath(); ctx.moveTo(pts[a][0], pts[a][1]); ctx.lineTo(pts[b][0], pts[b][1]);
      ctx.strokeStyle = (pts[a][2] + pts[b][2]) > 0 ? curState.primary : "#8E5B16";
      ctx.lineWidth = 2; ctx.stroke();
    }
    for (const [x, y, z] of pts) {
      ctx.beginPath(); ctx.arc(x, y, z > 0 ? 3.8 : 2.2, 0, Math.PI * 2);
      ctx.fillStyle = curState.spark; ctx.fill();
    }
    requestAnimationFrame(frameTick);
  }
  requestAnimationFrame(frameTick);
})();
`;

export function readPublicSummary(runPath) {
  if (!runPath || !existsSync(runPath)) return {};
  try {
    const run = JSON.parse(readFileSync(runPath, 'utf8'));
    const metrics = Object.values(run.metrics ?? {});
    const measured = metrics.filter((m) => typeof m?.value === 'number').length;
    return {
      measured,
      total: metrics.length,
      ...(Number.isFinite(run.score) ? { master: Math.round(run.score) } : {}),
    };
  } catch {
    return {};
  }
}

export function injectHtml(html, summary = {}) {
  const clean = html.replace(/<!-- codysseus-fx -->[\s\S]*?<!-- \/codysseus-fx -->/g, '');
  const snippet = `${MARKER}<link rel="icon" href="codysseus-icon.png" type="image/png"><link rel="stylesheet" href="codysseus-fx.css"><script id="codysseus-public-summary" type="application/json">${JSON.stringify(summary)}</script><script defer src="codysseus-fx.js"></script><!-- /codysseus-fx -->`;
  if (clean.includes('</head>')) return clean.replace('</head>', `${snippet}\n</head>`);
  return `${snippet}\n${clean}`;
}

export function enhancePages({ dist = 'quality/public/dist', assets = 'docs', runFile = null } = {}) {
  const distDir = resolve(dist);
  const assetsDir = resolve(assets);
  if (!existsSync(distDir)) throw new Error(`dist directory not found: ${dist}`);
  mkdirSync(distDir, { recursive: true });
  writeFileSync(join(distDir, 'codysseus-fx.css'), FX_CSS);
  writeFileSync(join(distDir, 'codysseus-fx.js'), FX_JS);
  for (const name of ASSETS) {
    const src = join(assetsDir, name);
    if (existsSync(src)) copyFileSync(src, join(distDir, name));
  }
  const summary = readPublicSummary(runFile ? resolve(runFile) : null);
  let updated = 0;
  for (const file of readdirSync(distDir).filter((f) => f.endsWith('.html')).sort()) {
    const p = join(distDir, file);
    writeFileSync(p, injectHtml(readFileSync(p, 'utf8'), summary));
    updated += 1;
  }
  return { updated };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const arg = (k, d) => {
    const i = args.indexOf(k);
    return i >= 0 && args[i + 1] ? args[i + 1] : d;
  };
  const out = enhancePages({
    dist: arg('--dist', 'quality/public/dist'),
    assets: arg('--assets', 'docs'),
    runFile: arg('--run', null),
  });
  console.log(`enhance-pages: updated ${out.updated} HTML page(s) in ${arg('--dist', 'quality/public/dist')}`);
}
