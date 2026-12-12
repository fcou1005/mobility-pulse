// Mobility Pulse — Städte › Städtevergleich der Woche (8.12.2026): Rangliste nach Fahrten je verfügbares Fahrzeug und Tag in der letzten vollständigen
// ISO-Woche, mit Vorwoche (Wert, Rang, Veränderung). Daten: auflagen/wochenbericht.json verlauf (Sammler, Montag; lib/pulse-weekly.js weekRanking).
// Teil des Berichtsmoduls (report.js ist die Fassade); Gemeinde anklicken wählt sie als Gebiet.
import { weekRanking, ptRanking } from './pulse-weekly.js';
import { t } from './i18n.js';
import { head, bindOnce, typeName } from './report-core.js';
import { bindCity, cityCell } from './report-avail.js';

const S = new WeakMap();
const SORTS = /** @type {const} */ (['rank', 'up', 'down']);

/** @param {HTMLElement} el @param {any} ctx */
export async function renderWeekRanking(el, ctx) {
  if (!el) return;
  let s = S.get(el); if (!s) S.set(el, s = { sort: 'rank', limit: 20, doc: undefined, at: null, ctx });
  s.ctx = ctx;
  bindOnce(el, 'weekrank', () => {
    bindCity(el, ctx);
    el.addEventListener('click', (e) => {
      const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('button[data-wr]')); if (!b) return;
      if (b.dataset.wr === 'more') s.limit += 20; else { s.sort = b.dataset.wr; s.limit = 20; }
      draw(el);
    });
  });
  // mit ?t= am Datenstand: neu laden, wenn ein neuer Stand kommt, und kein Eintrag unter „Nicht ladbare Dateien“, solange es noch keinen Bericht gibt
  const at = ctx.state?.latest?.at || 0;
  if (s.doc === undefined || s.at !== at) {
    if (s.doc === undefined) el.innerHTML = head(t('rep.wrTitle'), t('rep.wrLoading'));
    s.at = at; s.doc = await ctx.getJson(`${ctx.CFG.DATA}auflagen/wochenbericht.json?t=${at}`, { timeout: 30000 }).then((/** @type {any} */ r) => (r?.ok ? r.json : null)).catch(() => null);
  }
  draw(el);
}

/** @param {HTMLElement} el */
function draw(el) {
  // Anbieter und Fahrzeugart aus der Filterleiste (8.12.2026): je Anbieter aus verlaufOp (geht vor), je Art aus verlaufArt, sonst alle zusammen;
  // einzeln ab 350 Fahrten in der Woche
  const s = S.get(el), ctx = s.ctx, { esc, fmt } = ctx, op = ctx.state?.operator && ctx.state.operator !== 'all' ? ctx.state.operator : null;
  const ty = !op && ctx.state?.type && ctx.state.type !== 'all' ? ctx.state.type : null, lbl = op ? esc(op) : esc(typeName(ty));
  const R = weekRanking(s.doc, op ? { op, minTrips: 350 } : ty ? { type: ty, minTrips: 350 } : {});
  el.hidden = !R?.rows.length && !((ty || op) && s.doc?.verlauf); // ohne Bericht (vor dem ersten Montag) kein leeres Panel
  if (!R?.rows.length) { el.innerHTML = el.hidden ? '' : head(t('rep.wrTitle'), t((op ? s.doc?.verlaufOp : s.doc?.verlaufArt) ? 'rep.wrTypeNone' : 'rep.wrTypeLater', { type: lbl })); return; }
  const scope = ctx.state?.scope && ctx.state.scope !== 'DE' ? ctx.state.scope : null, dm = (/** @type {string} */ d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
  const end = new Date(Date.parse(`${R.mon}T12:00:00Z`) + 6 * 864e5).toISOString().slice(0, 10);
  const rows = s.sort === 'rank' ? R.rows : R.rows.filter(r => r.chg != null).sort((a, b) => (s.sort === 'up' ? b.chg - a.chg : a.chg - b.chg));
  const show = rows.slice(0, s.limit), mine = scope && !show.some(r => r.ags === scope) ? rows.find(r => r.ags === scope) : null;
  const pct = (/** @type {number|null} */ x) => (x == null ? '—' : Math.round(Math.abs(x) * 100) === 0 ? '±0 %' : `${x > 0 ? '+' : '−'}${fmt(Math.abs(x) * 100)} %`);
  const move = (/** @type {any} */ r) => (r.prevRank == null ? `<span class="muted" title="${esc(t('rep.wrNewTip'))}">${t('rep.wrNew')}</span>` : r.prevRank === r.rank ? '<span class="muted">=</span>'
    : `<span title="${esc(t('rep.wrMoveTip', { n: fmt(r.prevRank) }))}">${r.prevRank > r.rank ? '▲' : '▼'} ${fmt(Math.abs(r.prevRank - r.rank))}</span>`);
  const tr = (/** @type {any} */ r) => `<tr${r.ags === scope ? ' class="rp-sel" aria-current="true"' : ''}><td class="n">${fmt(r.rank)}</td><td class="n">${move(r)}</td><td>${cityCell(ctx, r.ags, ctx.muniName?.(r.ags) || r.ags, null)}</td>`
    + `<td class="n"><b>${fmt(r.perVeh, 2)}</b></td><td class="n">${r.prev == null ? '—' : fmt(r.prev, 2)}</td><td class="n">${pct(r.chg)}</td><td class="n mh">${fmt(r.trips)}</td></tr>`;
  const btn = (/** @type {string} */ k) => `<button type="button" class="chip${s.sort === k ? ' on' : ''}" data-wr="${k}" aria-pressed="${s.sort === k}">${t(`rep.wrSort_${k}`)}</button>`;
  el.innerHTML = head(t('rep.wrTitle'), t(op ? 'rep.wrSubOp' : ty ? 'rep.wrSubType' : 'rep.wrSub', { kw: R.kw, from: dm(R.mon), to: dm(end), n: fmt(R.rows.length), type: lbl }), `<div class="rp-ctl rp-noprint">${SORTS.map(btn).join('')}</div>`)
    + `<div class="tbl" tabindex="0" role="region" aria-label="${esc(t('rep.wrTitle'))}"><table><thead><tr><th class="n">${t('rep.wrColRank')}</th><th class="n">${t('rep.wrColMove')}</th><th>${t('rep.wrColCity')}</th><th class="n">${t('rep.wrColPerVeh')}</th><th class="n">${t('rep.wrColPrev')}</th><th class="n">${t('rep.wrColChg')}</th><th class="n mh">${t('rep.wrColTrips')}</th></tr></thead>`
    + `<tbody>${show.map(tr).join('')}${mine ? tr(mine) : ''}</tbody></table></div>`
    + `${rows.length > show.length ? `<button type="button" class="chip" data-wr="more">${t('rep.wrMore', { n: fmt(Math.min(20, rows.length - show.length)) })}</button>` : ''}<p class="muted small">${t('rep.wrNote')}</p>`;
}

/**
 * ÖPNV-Städtevergleich der Woche (12.12.2026, P-4): Rangliste nach Anteil pünktlicher Halte (unter 5 Min. Verspätung) der letzten vollständigen Woche, mit
 * Vorwoche; aus wochenbericht.json verlaufPt (lib/pulse-weekly.js ptRanking). Ohne Verlauf (vor dem ersten Montag) bleibt das Panel verborgen.
 * @param {HTMLElement} el @param {any} ctx
 */
export async function renderPtRanking(el, ctx) {
  if (!el) return;
  let s = S.get(el); if (!s) S.set(el, s = { sort: 'rank', limit: 20, doc: undefined, at: null, ctx });
  s.ctx = ctx;
  bindOnce(el, 'ptrank', () => { bindCity(el, ctx); el.addEventListener('click', (e) => { const b = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('button[data-pr]')); if (!b) return; if (b.dataset.pr === 'more') s.limit += 20; else { s.sort = b.dataset.pr; s.limit = 20; } drawPt(el); }); });
  const at = ctx.state?.latest?.at || 0;
  if (s.doc === undefined || s.at !== at) { s.at = at; s.doc = await ctx.getJson(`${ctx.CFG.DATA}auflagen/wochenbericht.json?t=${at}`, { timeout: 30000 }).then((/** @type {any} */ r) => (r?.ok ? r.json : null)).catch(() => null); }
  drawPt(el);
}
/** @param {HTMLElement} el */
function drawPt(el) {
  const s = S.get(el), ctx = s.ctx, { esc, fmt } = ctx, R = ptRanking(s.doc); el.hidden = !R?.rows.length; if (el.hidden) { el.innerHTML = ''; return; }
  const scope = ctx.state?.scope && ctx.state.scope !== 'DE' ? ctx.state.scope : null, dm = (/** @type {string} */ d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`, end = new Date(Date.parse(`${R.mon}T12:00:00Z`) + 6 * 864e5).toISOString().slice(0, 10);
  // Auf-/Absteiger (R-5): ohne Städte mit dünner Echtzeit (unter 50 % der laufenden Fahrten) – dort schwankt der Anteil mit der Abdeckung, nicht mit dem Betrieb
  const rows = s.sort === 'rank' ? R.rows : R.rows.filter(r => r.chg != null && !(r.rt != null && r.rt < 0.5)).sort((a, b) => (s.sort === 'up' ? b.chg - a.chg : a.chg - b.chg)), show = rows.slice(0, s.limit), mine = scope && !show.some(r => r.ags === scope) ? rows.find(r => r.ags === scope) : null;
  const pc = (/** @type {number} */ x) => `${fmt(Math.round(x * 1000) / 10, 1)} %`, pp = (/** @type {number|null} */ x) => (x == null ? '—' : `${x >= 0 ? '+' : '−'}${fmt(Math.abs(Math.round(x * 1000) / 10), 1)}`);
  const move = (/** @type {any} */ r) => (r.prevRank == null ? `<span class="muted">${t('rep.wrNew')}</span>` : r.prevRank === r.rank ? '<span class="muted">=</span>' : `<span title="${esc(t('rep.wrMoveTip', { n: fmt(r.prevRank) }))}">${r.prevRank > r.rank ? '▲' : '▼'} ${fmt(Math.abs(r.prevRank - r.rank))}</span>`);
  const tr = (/** @type {any} */ r) => `<tr${r.ags === scope ? ' class="rp-sel" aria-current="true"' : ''}><td class="n">${fmt(r.rank)}</td><td class="n">${move(r)}</td><td>${cityCell(ctx, r.ags, ctx.muniName?.(r.ags) || r.ags, null)}</td><td class="n"><b>${pc(r.punkt)}</b></td><td class="n">${r.prev == null ? '—' : pc(r.prev)}</td><td class="n">${pp(r.chg)}</td><td class="n mh">${pc(r.ausfall)}</td><td class="n mh">${fmt(r.n)}</td><td class="n mh"${r.rt != null && r.rt < 0.5 ? ' style="color:var(--warn,#b45309)"' : ''}>${r.rt == null ? '—' : pc(r.rt)}</td></tr>`;
  const btn = (/** @type {string} */ k) => `<button type="button" class="chip${s.sort === k ? ' on' : ''}" data-pr="${k}" aria-pressed="${s.sort === k}">${t(`rep.wrSort_${k}`)}</button>`;
  el.innerHTML = head(t('rep.ptTitle'), t('rep.ptSub', { kw: R.kw, from: dm(R.mon), to: dm(end), n: fmt(R.rows.length) }), `<div class="rp-ctl rp-noprint">${SORTS.map(btn).join('')}</div>`)
    + `<div class="tbl" tabindex="0" role="region" aria-label="${esc(t('rep.ptTitle'))}"><table><thead><tr><th class="n">${t('rep.wrColRank')}</th><th class="n">${t('rep.wrColMove')}</th><th>${t('rep.wrColCity')}</th><th class="n">${t('rep.ptColPunkt')}</th><th class="n">${t('rep.ptColPrev')}</th><th class="n">${t('rep.ptColChg')}</th><th class="n mh">${t('rep.ptColAusfall')}</th><th class="n mh">${t('rep.ptColN')}</th><th class="n mh" title="${esc(t('rep.ptRtTip'))}">${t('rep.ptColRt')}</th></tr></thead>`
    + `<tbody>${show.map(tr).join('')}${mine ? tr(mine) : ''}</tbody></table></div>${rows.length > show.length ? `<button type="button" class="chip" data-pr="more">${t('rep.wrMore', { n: fmt(Math.min(20, rows.length - show.length)) })}</button>` : ''}<p class="muted small">${t('rep.ptNote')}</p>`;
}
