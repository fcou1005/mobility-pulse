// Mobility Pulse — Ansicht „Laden“ (28.12.2026, LD-1 und LD-4): öffentliche Ladestationen in ganz Deutschland mit Stand jetzt. Karte der Standorte (frei,
// voll, gestört), Prognose der nächsten 12 Stunden, freie Schnelllader, Betreiber; deutschlandweit Karte und Vergleich der Städte. Eigene Ortswahl, weil es
// Ladestationen in rund 5.000 Gemeinden gibt, Sharing nur in gut 1.100. renderLaden(el, ctx), ctx = rpCtx().
// Daten: laden/lage.json, laden/orte/<Land>.json, laden/gemeinden.json (scripts/collect/32-laden.mjs, lib/pulse-laden-orte.js). Handbuch: handbuch/laden.md.
import { t, dateFmt } from './i18n.js';
import { LAND, ZONE } from './pulse-zone.js';
import { LADEN, fresh, rate, upcoming } from './pulse-laden.js';
import { ENERGIE_LANDS, loadEnergie } from './laden-data.js';
import { SITE, byOperator, outlookOf, siteNow } from './pulse-laden-orte.js';
import { putAnswer } from './answer.js';
import { chartSpec, tableButton } from './charttip.js';
import { seriesColor } from './tokens.js';

const CLS = ['hpc', 'dc', 'ac'], TABS = LAND === 'FR' ? ['orte', 'strecke', 'ausbau', 'tanken'] : ['orte', 'strecke', 'ausbau'], S = { run: 0, tab: 'orte', ags: /** @type {string|null} */ (null), scope: /** @type {string|null} */ (null), cls: 'all', free: false, sort: 'busy', more: 15, rank: 15 };
const load = (ctx, f) => loadEnergie(ctx, `laden/${f}`);
const hh = (ms) => dateFmt({ hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(new Date(ms));
const sumOf = (g) => CLS.reduce((a, c) => { const r = g?.[c]; if (r) for (let i = 0; i < 4; i++) a[i] += r[i]; return a; }, [0, 0, 0, 0]);
const freeOf = (r) => (r ? Math.max(0, r[0] - r[1] - r[2] - r[3]) : 0);
const color = (c) => seriesColor(c === 'hpc' ? 1 : c === 'dc' ? 0 : 3);
/** Stufen der Belegung auf der Deutschlandkarte: eine Farbe, heller bis kräftiger */
const LEVEL = [0.05, 0.1, 0.15, 0.25], levelOf = (q) => { let i = 0; while (i < LEVEL.length && q >= LEVEL[i]) i++; return i; }, OPAC = [0.15, 0.32, 0.5, 0.7, 0.92];

/** gewähltes Gebiet als Schlüssel der Ladestationen; in Frankreich heißen die Gemeinden dort nach INSEE, im Datenstand nicht: Abgleich über den Namen */
function scopeAgs(ctx, L, G) {
  const s = ctx.state.scope; if (!s || s === 'DE') return 'DE'; if (LAND === 'DE' || L.g?.[s]) return s;
  const n = String(ctx.muniName(s)).toLowerCase(), hit = Object.entries(G?.g || {}).filter(([, x]) => x[0].toLowerCase() === n).sort((a, b) => sumOf(L.g?.[b[0]])[0] - sumOf(L.g?.[a[0]])[0])[0]; return hit ? hit[0] : 'DE';
}
/** Teil, in dem ein Abschnitt steht (Suche „Springen“, web/search-jump.js) */
const TAB_OF = { 'lad.tripTitle': 'strecke', 'lad.linesTitle': 'strecke', 'lad.needTitle': 'ausbau', 'lad.gapTitle': 'ausbau', 'lad.fullTitle': 'ausbau', 'lad.growTitle': 'ausbau', 'lad.tkTitle': 'tanken', 'lad.tkNear': 'tanken' };
export async function renderLaden(el, ctx) {
  const want = globalThis.mpJump; if (want?.view === 'laden' && Date.now() - want.at < 60000) { globalThis.mpJump = null; const tb = TAB_OF[want.key] || 'orte'; if (TABS.includes(tb)) S.tab = tb; }
  if (!el.dataset.jump) { el.dataset.jump = '1'; document.addEventListener('mp-jump', (/** @type {any} */ e) => { const tb = TAB_OF[e.detail.key] || 'orte'; if (e.detail.view === 'laden' && TABS.includes(tb) && tb !== S.tab && S.last) { S.tab = tb; renderLaden(el, S.last); } }); }
  S.last = ctx;
  const run = ++S.run, { esc, fmt: f } = ctx; ensureCss();
  if (S.scope !== ctx.state.scope) { S.scope = ctx.state.scope; S.ags = null; S.more = S.rank = 15; }
  if (!ENERGIE_LANDS.includes(LAND)) { putAnswer(el, { id: 'laden', sentence: t('lad.onlyDe'), kpis: [] }); el.innerHTML = ''; return; }
  const [L, G] = await Promise.all([load(ctx, 'lage.json'), load(ctx, 'gemeinden.json')]); if (run !== S.run) return;
  const stale = !L || !fresh(L.at, Date.now());
  if (!L) { putAnswer(el, { id: 'laden', sentence: t('lad.none'), kpis: [] }); el.innerHTML = ''; return; }
  const ags = S.ags || scopeAgs(ctx, L, G), city = ags !== 'DE', name = city ? G?.g?.[ags]?.[0] || ctx.muniName(ags) : t('lad.germany');
  const g = city ? L.g?.[ags] : L.sum, T = sumOf(g), fast = [0, 1, 2, 3].map(i => (g?.hpc?.[i] || 0) + (g?.dc?.[i] || 0)), pct = (x) => (x == null ? '–' : `${f(x * 100, 0)} %`), known = T[0] - T[2] - T[3];
  const deAll = sumOf(L.sum), rDe = rate(deAll);
  if (!T[0]) putAnswer(el, { id: 'laden', sentence: t('lad.noneCity', { name: `<b>${esc(name)}</b>` }), kpis: [] });
  else putAnswer(el, { id: 'laden', sentence: `${t('lad.answer', { name: `<b>${esc(name)}</b>`, free: `<strong>${f(freeOf(T))}</strong>`, n: f(T[0]) })}${stale ? ` <span class="warn-text">${t('lad.stale')}</span>` : ''}`,
    kpis: [{ label: t('lad.kFast'), value: fast[0] ? f(freeOf(fast)) : '–', cmp: fast[0] ? t('lad.of', { n: f(fast[0]) }) : t('lad.kNoFast') },
      { label: t('lad.kBusy'), value: known >= LADEN.minPoints ? pct(T[1] / known) : '–', cmp: city ? t('lad.kDe', { p: pct(rDe) }) : t('lad.kBusySub', { n: f(T[1]) }) },
      { label: t('lad.kBroken'), value: f(T[2]), cmp: `${pct(T[2] / T[0])}${city ? `, ${t('lad.kDe', { p: pct(deAll[2] / deAll[0]) })}` : ''}` }], how: t('lad.how', { min: LADEN.minPoints }), asOf: dateFmt({ dateStyle: 'short', timeStyle: 'short', timeZone: ZONE }).format(new Date(L.at)) });
  const by = [...new Set((L.quellen || []).filter(q => q.lizenz === 'cc-by/4.0').map(q => q.von || q.name).filter(Boolean))].map(esc).join(', ');
  const names = Object.entries(G?.g || {}).filter(([a]) => L.g?.[a]).map(([a, x]) => [x[0], a]).sort((a, b) => a[0].localeCompare(b[0], 'de'));
  const src = LAND === 'FR' ? t('lad.sourceFr') : `${t('lad.source')}${by ? ` ${t('lad.by', { by })}` : ''} ${t('lad.srcNote')}`;
  const pickHtml = `<div class="panel lad-pick"><label for="lad-q">${t('lad.place')}</label><input id="lad-q" list="lad-dl" autocomplete="off" placeholder="${esc(t(LAND === 'FR' ? 'lad.placePhFr' : 'lad.placePh', { n: f(names.length || Object.keys(L.g || {}).length) }))}" value="${city ? esc(name) : ''}"><datalist id="lad-dl"></datalist>${city ? `<button type="button" class="chip" id="lad-de">${t('lad.showDe')}</button>` : ''}<span class="muted small" id="lad-miss" role="status"></span></div>`;
  el.innerHTML = `<div class="lad-ctl lad-tabs"><div class="lad-tog" role="group" aria-label="${esc(t('lad.tabsAria'))}">${TABS.map(k => `<button type="button" data-tab="${k}" aria-pressed="${S.tab === k}">${t(`lad.tab_${k}`)}</button>`).join('')}</div></div>${S.tab === 'strecke' ? '' : pickHtml}${S.tab !== 'orte' ? '<div id="lad-part2"></div>' : `
    <div class="panel" id="lad-map-p"><div class="panel-head"><div><h2 data-i18n="lad.mapTitle">${t('lad.mapTitle')}</h2><div class="sub">${t(city ? 'lad.mapSubCity' : 'lad.mapSubDe')}</div></div></div><div id="lad-ctl"></div><div class="lad-map" role="region" aria-label="${esc(t('lad.mapTitle'))}"></div><div class="lad-keys" id="lad-keys"></div></div>
    <div class="panel" id="lad-fc"></div><div class="panel" id="lad-week"></div><div id="lad-more"></div>`}
    ${S.tab === 'tanken' ? '' : `<p class="muted small">${src}</p>`}`;
  el.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { S.tab = b.dataset.tab; renderLaden(el, ctx).then(() => el.querySelector(`[data-tab="${S.tab}"]`)?.focus()); }));
  if (S.tab !== 'strecke') bindPlace(el, ctx, names, city);
  if (S.tab !== 'orte') {
    const box = el.querySelector('#lad-part2'), isNow = () => run === S.run;
    if (S.tab === 'tanken') await import('./tanken.js').then(m => m.renderTanken(box, el, ctx, G, ags, name, isNow));
    else { const m = await import('./laden-plan.js'); if (!isNow()) return; if (S.tab === 'strecke') await m.renderStrecke(box, ctx, L, G, makeMap, isNow); else await m.renderAusbau(box, ctx, L, G, ags, isNow, (a) => pick(el, ctx, a)); }
    return;
  }
  weekPanel(el.querySelector('#lad-week'), ctx, L, ags, name);
  forecastPanel(el.querySelector('#lad-fc'), ctx, L, ags, name);
  if (city) await cityParts(el, ctx, L, G, ags, run); else deParts(el, ctx, L, G);
}
const again = (el, ctx) => renderLaden(el, ctx);
function bindPlace(el, ctx, names, city) {
  const q = /** @type {HTMLInputElement} */ (el.querySelector('#lad-q')), dl = el.querySelector('#lad-dl'), miss = el.querySelector('#lad-miss'), low = (s) => s.toLowerCase();
  // Liste erst beim Tippen und höchstens 30 Orte: 5.000 Einträge machen die Auswahl am Handy unbrauchbar
  const fill = () => { const v = low(q.value.trim()); const hit = v.length < 2 ? [] : [...names.filter(([n]) => low(n).startsWith(v)), ...names.filter(([n]) => !low(n).startsWith(v) && low(n).includes(v))].slice(0, 30); dl.innerHTML = hit.map(([n]) => `<option value="${ctx.esc(n)}"></option>`).join(''); };
  const go = () => { const v = low(q.value.trim()); if (!v) return; const hit = names.find(([n]) => low(n) === v) || names.find(([n]) => low(n).startsWith(v)); if (!hit) { miss.textContent = t('lad.placeMiss'); return; } if (hit[1] !== S.ags) pick(el, ctx, hit[1]); };
  q.addEventListener('focus', () => q.select()); q.addEventListener('input', () => { miss.textContent = ''; fill(); if (names.some(([n]) => n === q.value)) go(); }); q.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); }); q.addEventListener('change', go);
  if (city) el.querySelector('#lad-de')?.addEventListener('click', () => pick(el, ctx, 'DE'));
}
/** Ort wählen: Gemeinden mit Sharing stellen auch den Gebietsfilter um, die übrigen gelten nur hier */
function pick(el, ctx, ags) {
  S.more = S.rank = 15;
  if (ags !== ctx.state.scope && (ags === 'DE' || ctx.state.latest?.municipalities?.[ags])) { S.ags = null; ctx.setScope?.(ags); if (ctx.state.scope === ags) return; }
  S.ags = ags; again(el, ctx);
}

function forecastPanel(box, ctx, L, ags, name) {
  const { esc, fmt: f } = ctx, g = ags === 'DE' ? L.sum : L.g?.[ags], now = Date.now();
  const rows = CLS.map(c => ({ c, cur: rate(g?.[c]), up: upcoming(outlookOf(ags === 'DE' ? { ...L, g: { DE: L.sum } } : L, ags, c), L.at, now, 12) })).filter(r => r.cur != null && r.up.some(x => x.rate != null));
  const head = `<div class="panel-head"><div><h2 data-i18n="lad.fcTitle">${t('lad.fcTitle')}</h2><div class="sub">${t('lad.fcSub', { name: esc(name) })}</div></div></div>`;
  if (!rows.length) { box.innerHTML = `${head}<div class="empty">${t('lad.fcNone', { min: LADEN.minPoints })}</div>`; return; }
  const n = Math.min(...rows.map(r => r.up.length)) + 1, W = Math.max(320, Math.min(1100, Math.round((box.clientWidth || 800) - 40))), H = 220, pl = 40, pr = 12, pt = 12, pb = 28;
  const vals = rows.map(r => [r.cur, ...r.up.slice(0, n - 1).map(x => x.rate)]), top = Math.max(0.2, Math.ceil(Math.max(...vals.flat().filter(v => v != null)) * 10 + 0.3) / 10), x = (i) => pl + i * (W - pl - pr) / Math.max(1, n - 1), y = (v) => pt + (H - pt - pb) * (1 - v / top);
  const at = (i) => (i ? rows[0].up[i - 1].at : L.at), pc = (v) => (v == null ? '–' : `${f(v * 100, 0)} %`);
  const grid = [0, 0.5, 1].map(k => `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(top * k)}" y2="${y(top * k)}"/><text x="${pl - 5}" y="${y(top * k) + 4}" text-anchor="end">${pc(top * k)}</text>`).join('');
  const step = W < 520 ? 4 : 2, xl = Array.from({ length: n }, (_, i) => (i % step ? '' : `<text x="${x(i).toFixed(1)}" y="${H - 8}" text-anchor="${!i ? 'start' : i === n - 1 ? 'end' : 'middle'}">${i ? hh(at(i)) : esc(t('lad.now'))}</text>`)).join('');
  const lines = vals.map((v, k) => { let d = '', open = false; v.forEach((q, i) => { if (q == null) { open = false; return; } d += `${open ? 'L' : 'M'}${x(i).toFixed(1)} ${y(q).toFixed(1)}`; open = true; }); return `<path style="stroke:${color(rows[k].c)}${rows[k].c === 'dc' ? ';stroke-dasharray:6 4' : ''}" d="${d}"/><circle cx="${x(0)}" cy="${y(v[0]).toFixed(1)}" r="4" fill="${color(rows[k].c)}"/>`; }).join('');
  const cs = chartSpec({ n, x, top: pt, bottom: H - pb, head: (i) => (i ? hh(at(i)) : `${t('lad.now')}, ${hh(L.at)}`), label: t('lad.fcTitle'), colHead: t('lad.hour'), cols: rows.map(r => t(`lad.cls_${r.c}`)), cell: (i, k) => pc(vals[k][i]), rows: (i) => rows.map((r, k) => ({ color: color(r.c), label: t(`lad.cls_${r.c}`), value: pc(vals[k][i]), sort: vals[k][i] ?? -1 })) });
  const m = rows[0], u = m.up.slice(0, n - 1).filter(q => q.rate != null), lo = u.reduce((a, b) => (b.rate < a.rate ? b : a), u[0]), hi = u.reduce((a, b) => (b.rate > a.rate ? b : a), u[0]);
  const lead = hi && hi.rate - lo.rate >= 0.03 ? t('lad.fcLead', { cls: t(`lad.cls_${m.c}`), hi: hh(hi.at), hp: `<b>${pc(hi.rate)}</b>`, lo: hh(lo.at), lp: `<b>${pc(lo.rate)}</b>` }) : t('lad.fcFlat', { cls: t(`lad.cls_${m.c}`), p: `<b>${pc(m.cur)}</b>` });
  const hit = L.treffer?.['6'] || L.treffer?.['1'], hitTxt = hit ? ` ${t('lad.fcHit', { h: L.treffer['6'] ? 6 : 1, a: f(hit.mae * 100, 0), b: f(hit.naiv * 100, 0) })}` : '';
  box.innerHTML = `${head}<p>${lead}</p><div class="lad-keys">${rows.map(r => `<span><i class="ln${r.c === 'dc' ? ' da' : ''}" style="border-color:${color(r.c)}"></i>${t(`lad.cls_${r.c}`)}</span>`).join('')}</div>
    <div class="lad-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(t('lad.fcTitle'))}" ${cs.attrs}>${grid}${lines}${xl}</svg></div>${tableButton(cs.id)}<p class="muted small">${t('lad.fcNote')}${n < 12 ? ` ${t('lad.fcShort')}` : ''}${hitTxt}</p>`;
}

/** Übliche Belegung je Wochentag und Uhrzeit: Verlauf des Landes plus Niveau des Orts */
function weekPanel(box, ctx, L, ags, name) {
  const { esc, fmt: f } = ctx, c = L.woche?.hpc ? 'hpc' : 'ac', off = ags === 'DE' ? 0 : L.niveau?.[ags]?.[c], W = L.woche?.[c]; if (!W || W.filter(v => v != null).length < 120) { box.remove(); return; }
  const v = W.map(x => (x == null ? null : Math.min(1, Math.max(0, x + (off || 0))))), ok = v.map((x, i) => [x, i]).filter(x => x[0] != null), max = Math.max(...ok.map(x => x[0])), min = Math.min(...ok.map(x => x[0])), day = (d, o) => dateFmt({ weekday: o, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 11, 7 + d))), pct = (x) => `${f(x * 100, 0)} %`;
  const hi = ok.reduce((a, b) => (b[0] > a[0] ? b : a)), lo = ok.filter(x => x[1] % 24 >= 8 && x[1] % 24 < 20).reduce((a, b) => (b[0] < a[0] ? b : a)), at = (i) => t('lad.wkAt', { d: day(Math.floor(i / 24), 'long'), h: i % 24 });
  box.innerHTML = `<div class="panel-head"><div><h2 data-i18n="lad.wkTitle">${t('lad.wkTitle')}</h2><div class="sub">${t('lad.wkSub', { name: esc(name), cls: t(`lad.cls_${c}`) })}</div></div></div><p class="lad-lead">${t('lad.wkLead', { hi: `<b>${at(hi[1])}</b>`, hp: pct(hi[0]), lo: `<b>${at(lo[1])}</b>`, lp: pct(lo[0]) })}</p>
    <div class="lad-wk" role="img" aria-label="${esc(t('lad.wkTitle'))}">${[0, 1, 2, 3, 4, 5, 6].map(d => `<span class="d">${day(d, 'short')}</span>${v.slice(d * 24, d * 24 + 24).map((x, h) => `<i title="${esc(`${at(d * 24 + h)}: ${x == null ? '–' : pct(x)}`)}"${x == null ? '' : ` style="background:color-mix(in srgb,var(--accent) ${Math.round(8 + 87 * (x - min) / Math.max(0.01, max - min))}%,transparent)"`}></i>`).join('')}`).join('')}<span class="d"></span>${Array.from({ length: 24 }, (_, h) => `<span class="h">${h % 6 ? '' : h}</span>`).join('')}</div><p class="muted small">${t('lad.wkNote', { lo: pct(min), hi: pct(max), n: f(L.profilWochen) })}${ags !== 'DE' && off == null ? ` ${t('lad.wkDe')}` : ''}</p>`;
}

/** passt der Standort zu Klasse und „nur frei“? */
const shown = (r) => (S.cls === 'all' || r[SITE[S.cls]] > 0) && (!S.free || (S.cls === 'all' ? siteNow(r).free > 0 : r[SITE[S.cls]] - r[SITE[S.cls] + 1] > 0 && siteNow(r).free > 0));
function controls(el, ctx, redraw, free) {
  const box = el.querySelector('#lad-ctl');
  box.innerHTML = `<div class="lad-ctl"><div class="lad-tog" role="group" aria-label="${ctx.esc(t('lad.clsAria'))}">${['all', ...CLS].map(c => `<button type="button" data-c="${c}" aria-pressed="${S.cls === c}">${t(`lad.f_${c}`)}</button>`).join('')}</div>${free ? `<label class="lad-free"><input type="checkbox" id="lad-free"${S.free ? ' checked' : ''}> ${t('lad.onlyFree')}</label>` : ''}</div>`;
  box.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => { S.cls = b.dataset.c; box.querySelectorAll('[data-c]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); redraw(); }));
  box.querySelector('#lad-free')?.addEventListener('change', (e) => { S.free = e.target.checked; redraw(); });
}
function makeMap(el) {
  const Lf = globalThis.L, box = el.querySelector('.lad-map'); if (!Lf || !box) return null;
  const map = Lf.map(box, { zoomControl: true, preferCanvas: true, zoomSnap: 0.5 });
  Lf.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: t('app.openstreetmapContributors') }).addTo(map);
  import('./mapkeys.js').then(m => { m.mapKeys(map); m.locateControl(map); }).catch(() => {});
  return { Lf, map, layer: Lf.layerGroup().addTo(map) };
}
const route = (r) => `https://www.google.com/maps/dir/?api=1&destination=${r[SITE.lat]},${r[SITE.lon]}`;
const partsTxt = (r, f) => CLS.filter(c => r[SITE[c]]).map(c => t('lad.part', { cls: t(`lad.cls_${c}`), busy: f(r[SITE[c] + 1]), n: f(r[SITE[c]]) })).join('<br>');
const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

async function cityParts(el, ctx, L, G, ags, run) {
  const { esc, fmt: f } = ctx, D = await load(ctx, `orte/${/^97/.test(ags) ? ags.slice(0, 3) : ags.slice(0, 2)}.json`); if (run !== S.run) return;
  const rows = (D?.o || []).filter(r => r[SITE.ags] === ags), more = el.querySelector('#lad-more');
  if (!rows.length) { el.querySelector('#lad-map-p').innerHTML = `<div class="panel-head"><div><h2>${t('lad.mapTitle')}</h2></div></div><div class="empty">${t(D && !D.fertig ? 'lad.building' : L.g?.[ags] ? 'lad.building' : 'lad.noSites')}</div>`; return; }
  const M = makeMap(el), ops = D.op, st = { free: css('--ok'), full: css('--warn'), broken: css('--bad'), unknown: css('--muted') };
  const draw = (fit) => {
    if (M) { M.layer.clearLayers(); const pts = /** @type {any} */ ([]);
      for (const r of [...rows].sort((a, b) => siteNow(b).n - siteNow(a).n)) { if (!shown(r)) continue; const x = siteNow(r), c = st[x.state];
        M.Lf.circleMarker([r[0], r[1]], { radius: 4 + Math.min(9, Math.sqrt(x.n) * 1.6), color: c, weight: x.state === 'free' ? 1.5 : 3, dashArray: x.state === 'broken' ? '3 3' : null, fillColor: x.state === 'free' ? c : css('--panel'), fillOpacity: x.state === 'free' ? 0.75 : 0.6 }).addTo(M.layer)
          .bindPopup(`<b>${esc(r[SITE.name] || ops[r[SITE.op]])}</b><br>${esc(ops[r[SITE.op]])}<br>${partsTxt(r, f)}${x.broken ? `<br>${t('lad.nBroken', { n: f(x.broken) })}` : ''}${x.unknown ? `<br>${t('lad.nUnknown', { n: f(x.unknown) })}` : ''}<br><a href="${route(r)}" target="_blank" rel="noopener">${t('lad.route')}</a>`);
        pts.push([r[0], r[1]]); }
      if (fit && pts.length) M.map.fitBounds(pts, { padding: [24, 24], maxZoom: 15 }); else if (fit) M.map.setView([rows[0][0], rows[0][1]], 12); }
    const box = more.querySelector('#lad-sites'); if (box) sitesTable(box, ctx, rows, ops, () => draw(false));
  };
  el.querySelector('#lad-keys').innerHTML = ['free', 'full', 'broken', 'unknown'].map(k => `<span><i class="${k}" style="--c:${st[k]}"></i>${t(`lad.st_${k}`)}</span>`).join('') + `<span>${t('lad.sizeNote')}</span>`;
  const O = byOperator(rows, ops);
  if (!D.fertig) el.querySelector('#lad-ctl').insertAdjacentHTML('beforebegin', `<p class="warn-text small" id="lad-part">${t('lad.partial')}</p>`);
  more.innerHTML = `<div class="panel"><div class="panel-head"><div><h2 data-i18n="lad.sitesTitle">${t('lad.sitesTitle')}</h2><div class="sub">${t('lad.sitesSub')}</div></div></div><div id="lad-sites"></div></div>${operatorsPanel(ctx, O.map(o => [o.op, o.sites, o.n, o.busy, o.broken, o.unknown, o.hpc]))}${rankPanel()}`; const rank = () => ranking(el, more.querySelector('#lad-rank'), ctx, () => cityRows(ctx, L, G), ags); rank();
  controls(el, ctx, () => { S.more = S.rank = 15; draw(false); rank(); }, true); draw(true);
}
function sitesTable(box, ctx, rows, ops, redraw) {
  const { esc, fmt: f } = ctx, k = S.cls === 'all' ? null : SITE[S.cls], freeIn = (r) => (k == null ? siteNow(r).free : Math.min(siteNow(r).free, r[k] - r[k + 1])), size = (r) => (k == null ? siteNow(r).n : r[k]);
  const list = rows.filter(shown).map(r => ({ r, x: siteNow(r), fr: freeIn(r), n: size(r), pw: r[SITE.hpc] ? 2 : r[SITE.dc] ? 1 : 0 })).sort((a, b) => +(b.fr > 0) - +(a.fr > 0) || (k == null ? b.pw - a.pw : 0) || b.fr - a.fr || b.n - a.n);
  if (!list.length) { box.innerHTML = `<div class="empty">${t('lad.sitesNone')}</div>`; return; }
  box.innerHTML = `<div class="tbl" tabindex="0" role="region" aria-label="${esc(t('lad.sitesTitle'))}"><table><thead><tr><th>${t('lad.cSite')}</th><th class="n">${t('lad.cFree')}</th><th class="mh">${t('lad.cPower')}</th><th></th></tr></thead><tbody>${list.slice(0, S.more).map(({ r, x, fr, n }) => `<tr><td class="wrap"><b>${esc(r[SITE.name] || ops[r[SITE.op]])}</b><br><span class="muted small">${esc(ops[r[SITE.op]])}</span></td><td class="n">${x.state === 'unknown' ? t('lad.st_unknown') : t('lad.freeOf', { a: `<b>${f(fr)}</b>`, n: f(n) })}</td><td class="mh">${CLS.filter(c => r[SITE[c]]).map(c => `${f(r[SITE[c]])} × ${t(`lad.s_${c}`)}`).join(', ')}</td><td><a href="${route(r)}" target="_blank" rel="noopener">${t('lad.route')}</a></td></tr>`).join('')}</tbody></table></div>${list.length > S.more ? `<button type="button" class="chip" id="lad-mehr">${t('lad.more', { n: f(Math.min(25, list.length - S.more)), all: f(list.length) })}</button>` : ''}`;
  box.querySelector('#lad-mehr')?.addEventListener('click', () => { S.more += 25; redraw(); });
}
/** Betreiber: rows = [Name, Standorte, Ladepunkte, belegt, gestört, ohne Meldung, HPC] */
function operatorsPanel(ctx, rows) {
  if (!rows?.length) return ''; const { esc, fmt: f } = ctx, pc = (a, b) => (b >= LADEN.minPoints ? `${f(a / b * 100, 0)} %` : '–');
  const tr = (r) => `<tr><td class="wrap">${esc(r[0] || t('lad.noOp'))}</td><td class="n mh">${f(r[1])}</td><td class="n">${f(r[2])}</td><td class="n mh">${f(r[6])}</td><td class="n">${pc(r[3], r[2] - r[4] - r[5])}</td><td class="n">${pc(r[4], r[2])}</td></tr>`, head = `<thead><tr><th>${t('lad.cOp')}</th><th class="n mh">${t('lad.cSites')}</th><th class="n">${t('lad.cPoints')}</th><th class="n mh">${t('lad.cHpc')}</th><th class="n">${t('lad.cBusy')}</th><th class="n">${t('lad.cBroken')}</th></tr></thead>`;
  const tbl = (a) => `<div class="tbl" tabindex="0" role="region" aria-label="${esc(t('lad.opTitle'))}"><table>${head}<tbody>${a.map(tr).join('')}</tbody></table></div>`;
  return `<div class="panel"><div class="panel-head"><div><h2 data-i18n="lad.opTitle">${t('lad.opTitle')}</h2><div class="sub">${t('lad.opSub')}</div></div></div>${tbl(rows.slice(0, 10))}${rows.length > 10 ? `<details class="lad-det"><summary>${t('lad.opMore', { n: f(rows.length - 10) })}</summary>${tbl(rows.slice(10, 60))}</details>` : ''}</div>`;
}

const rowOf = (g) => (S.cls === 'all' ? sumOf(g) : g?.[S.cls] || [0, 0, 0, 0]);
const cityRows = (ctx, L, G) => Object.entries(L.g || {}).map(([a, g]) => { const r = rowOf(g); return { a, r, name: G?.g?.[a]?.[0] || ctx.muniName(a), q: rate(r), b: r[0] ? r[2] / r[0] : 0, p: G?.g?.[a] }; }).filter(x => x.r[0] >= LADEN.minPoints);
const rankPanel = () => `<div class="panel"><div class="panel-head"><div><h2 data-i18n="lad.rankTitle">${t('lad.rankTitle')}</h2><div class="sub">${t('lad.rankSub')}</div></div></div><div id="lad-rank"></div></div>`;
/** Städte im Vergleich, deutschlandweit und unter jedem Ort (dort ist er markiert) */
function ranking(el, box, ctx, list, own = null) {
  const { esc, fmt: f } = ctx, A = list(), pc = (x) => (x == null ? '–' : `${f(x * 100, 0)} %`);
    const min = S.cls === 'all' ? 200 : S.cls === 'ac' ? 150 : 30, R = A.filter(x => x.r[0] >= min && x.q != null), key = { busy: (x) => -x.q, calm: (x) => x.q, broken: (x) => -x.b, size: (x) => -x.r[0] }[S.sort]; R.sort((a, b) => key(a) - key(b));
    box.innerHTML = `<div class="lad-ctl"><div class="lad-tog" role="group" aria-label="${esc(t('lad.sortAria'))}">${['busy', 'calm', 'broken', 'size'].map(k => `<button type="button" data-s="${k}" aria-pressed="${S.sort === k}">${t(`lad.sort_${k}`)}</button>`).join('')}</div></div>
      <div class="tbl" tabindex="0" role="region" aria-label="${esc(t('lad.rankTitle'))}"><table><thead><tr><th>${t('lad.cCity')}</th><th class="n">${t('lad.cFree')}</th><th class="n">${t('lad.cBusy')}</th><th class="n">${t('lad.cBroken')}</th></tr></thead><tbody>${R.slice(0, S.rank).map(x => `<tr${x.a === own ? ' class="own"' : ''}><td class="wrap"><button type="button" class="chip"${x.a === own ? ' aria-current="true"' : ''} data-a="${esc(x.a)}">${esc(x.name)}</button></td><td class="n">${t('lad.freeOf', { a: `<b>${f(freeOf(x.r))}</b>`, n: f(x.r[0]) })}</td><td class="n">${pc(x.q)}</td><td class="n">${pc(x.b)}</td></tr>`).join('')}</tbody></table></div>${R.length > S.rank ? `<button type="button" class="chip" id="lad-mehr">${t('lad.more', { n: f(Math.min(25, R.length - S.rank)), all: f(R.length) })}</button>` : ''}<p class="muted small">${t('lad.rankNote', { min: f(min) })}</p>`;
    box.querySelectorAll('[data-s]').forEach(b => b.addEventListener('click', () => { S.sort = b.dataset.s; ranking(el, box, ctx, list, own); box.querySelector(`[data-s="${S.sort}"]`)?.focus(); }));
    box.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => pick(el, ctx, b.dataset.a)));
    box.querySelector('#lad-mehr')?.addEventListener('click', () => { S.rank += 25; ranking(el, box, ctx, list, own); });
  }

function deParts(el, ctx, L, G) {
  const { esc, fmt: f } = ctx, more = el.querySelector('#lad-more'), M = makeMap(el), pc = (x) => (x == null ? '–' : `${f(x * 100, 0)} %`), c = css('--accent');
  const list = () => cityRows(ctx, L, G);
  const draw = (fit) => {
    const A = list();
    if (M) { M.layer.clearLayers(); const max = Math.max(1, ...A.map(x => x.r[0])), pts = /** @type {any} */ ([]);
      for (const x of A.sort((p, q) => q.r[0] - p.r[0])) { if (!x.p || x.q == null) continue;
        M.Lf.circleMarker([x.p[1], x.p[2]], { radius: 1.6 + 20 * Math.sqrt(x.r[0] / max), color: c, weight: 0.6, opacity: 0.7, fillColor: c, fillOpacity: OPAC[levelOf(x.q)] }).addTo(M.layer).bindPopup(() => { const d = document.createElement('div'); d.innerHTML = `<b>${esc(x.name)}</b><br>${t('lad.popCity', { free: f(freeOf(x.r)), n: f(x.r[0]), p: pc(x.q) })}<br><button type="button" class="chip">${t('lad.open')}</button>`; d.querySelector('button').addEventListener('click', () => pick(el, ctx, x.a)); return d; });
        pts.push([x.p[1], x.p[2]]); }
      if (fit) { if (pts.length) M.map.fitBounds(pts, { padding: [12, 12] }); else M.map.setView([51.2, 10.4], 6); } }
    ranking(el, more.querySelector('#lad-rank'), ctx, list);
  };
  el.querySelector('#lad-keys').innerHTML = OPAC.map((o, i) => `<span><i class="sq" style="background:color-mix(in srgb,var(--accent) ${Math.round(o * 100)}%,transparent)"></i>${i === 0 ? t('lad.lvUnder', { p: pc(LEVEL[0]) }) : i === LEVEL.length ? t('lad.lvOver', { p: pc(LEVEL[i - 1]) }) : `${f(LEVEL[i - 1] * 100, 0)}–${pc(LEVEL[i])}`}</span>`).join('') + `<span>${t('lad.lvNote')}</span>`;
  const st = L.stamm, part = st && st.quellenFertig < st.quellen; more.innerHTML = `${rankPanel()}${part ? `<p class="warn-text small">${t('lad.partial')}</p>` : ''}${operatorsPanel(ctx, L.betreiber)}`;
  controls(el, ctx, () => { S.more = S.rank = 15; draw(false); }, false); draw(true);
}

const LAD_CSS = `.lad-tabs{margin-top:0}#lad-part2{margin:var(--s4) 0}#lad-part2>.panel+.panel{margin-top:var(--s4)}@media (max-width:640px){#lad-part2 .mh{display:none}}.lad-form button{background:var(--accent);color:var(--accent-ink);border-color:transparent;font-weight:600}.lad-lead{margin:var(--s2) 0 var(--s3)}.lad-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10.5rem),1fr));gap:var(--s3);align-items:end;margin-bottom:var(--s3)}.lad-form label{display:grid;gap:4px;font-weight:600;font-size:.875rem;min-width:0}.lad-form input,.lad-form select{min-height:44px;width:100%;min-width:0;padding:0 var(--s3);font:inherit;font-weight:400;color:var(--fg);background:var(--bg);border:1px solid var(--line-2,var(--line));border-radius:var(--r-sm)}.lad-form button{min-height:44px}.lad-num{display:flex;align-items:center;gap:6px;font-weight:400}
.lad-stops{margin:0 0 var(--s4);padding-left:1.4rem}.lad-stops li{padding:var(--s2) 0;border-bottom:1px solid var(--line)}.lad-stops li:last-child{border:0}.lad-stop{display:grid;place-items:center;border-radius:50%;background:var(--accent);color:var(--accent-ink);font:600 .8125rem var(--sans);border:2px solid var(--panel)}.lad-list{margin:0;padding-left:1.2rem}.lad-list li{padding:3px 0}.lad-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,14rem),1fr));gap:var(--s4)}
.lad-wk{display:grid;grid-template-columns:2.2rem repeat(24,minmax(0,1fr));gap:2px;max-width:900px}.lad-wk i{display:block;aspect-ratio:1;min-height:12px;max-height:26px;width:100%;border-radius:2px;background:var(--bg-2)}.lad-wk .d,.lad-wk .h{font-size:.6875rem;color:var(--fg-2)}.lad-wk .h{white-space:nowrap}#lad-rank tr.own td{background:color-mix(in srgb,var(--accent) 12%,transparent)}@media (max-width:360px){#laden-panel td.n{white-space:normal}}#lad-more{margin:var(--s4) 0}#lad-more:empty{display:none}.lad-pick{display:flex;flex-wrap:wrap;gap:var(--s2) var(--s3);align-items:center}.lad-pick label{font-weight:600}.lad-pick input{flex:1 1 16rem;min-width:0;width:100%;max-width:26rem;min-height:40px;padding:0 var(--s3);font:inherit;color:var(--fg);background:var(--bg);border:1px solid var(--line-2,var(--line));border-radius:var(--r-sm)}
.lad-map{height:460px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--bg-2);isolation:isolate}@media (max-width:640px){.lad-map{height:360px}}
.lad-ctl{display:flex;flex-wrap:wrap;gap:var(--s2) var(--s4);align-items:center;margin:var(--s2) 0 var(--s3)}.lad-tog{display:flex;flex-wrap:wrap;gap:var(--s1)}.lad-tog button[aria-pressed="true"]{background:var(--accent);color:var(--accent-ink);border-color:transparent}.lad-free{display:inline-flex;align-items:center;gap:6px;min-height:32px}
.lad-keys{display:flex;flex-wrap:wrap;gap:var(--s1) var(--s4);font-size:.8125rem;color:var(--fg-2);margin:var(--s2) 0}.lad-keys i{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:-1px;border:3px solid var(--c);box-sizing:border-box}.lad-keys i.free{background:var(--c)}.lad-keys i.broken{border-style:dashed;border-width:2px}.lad-keys i.sq{border:1px solid var(--accent);border-radius:3px}.lad-keys i.ln{width:20px;height:0;border:0;border-top:3px solid;border-radius:0;vertical-align:middle}.lad-keys i.ln.da{border-top-style:dashed}
.lad-chart svg{display:block;width:100%;height:auto;max-width:1100px}.lad-chart text{fill:var(--fg-2);font-size:11px;font-family:var(--sans)}.lad-chart .gl{stroke:var(--line)}.lad-chart path{fill:none;stroke-width:2.6;stroke-linejoin:round;stroke-linecap:round}.lad-det{margin-top:var(--s3)}`;
function ensureCss() { if (document.getElementById('lad-css')) return; const s = document.createElement('style'); s.id = 'lad-css'; s.textContent = LAD_CSS; document.head.appendChild(s); }
