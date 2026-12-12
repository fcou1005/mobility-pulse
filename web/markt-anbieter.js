// @ts-check
// Weiße Flecken je Anbieter im Marktindex (13.12.2026, U-1): Städte, in denen Wettbewerber mit denselben Fahrzeugarten fahren und der gewählte
// Anbieter nicht – Nachfrage der Wettbewerber, nächste eigene Stadt, Cluster. Daten: markt/anbieter.json (lib/pulse-markt-anbieter.js, Sammler).
import { t } from './i18n.js';

const S = { op: /** @type {string|null} */ (null), sort: 'demand' };
const F = (/** @type {any} */ doc) => Object.fromEntries((doc?.fields || []).map((/** @type {string} */ f, /** @type {number} */ i) => [f, i]));

/** Operator der Ansicht: gemerkte Wahl, sonst Filter der Seite, sonst der mit dem größten Bestand @param {any} doc @param {any} ctx */
const opOf = (doc, ctx) => { const ops = Object.keys(doc?.ops || {}); return [S.op, ctx.state.op].find(o => o && ops.includes(o)) || ops.sort((a, b) => doc.ops[b].fleet - doc.ops[a].fleet)[0] || null; };

/** @param {any} ctx @param {any} doc */
function body(ctx, doc) {
  const op = opOf(doc, ctx), o = op ? doc.ops[op] : null; if (!o) return `<div class="empty">${t('mk.opgNone')}</div>`;
  const I = F(doc), rows = [...o.rows].sort((a, b) => (S.sort === 'near' ? (a[I.nearestKm] ?? 1e9) - (b[I.nearestKm] ?? 1e9) : 0));
  const ops = Object.keys(doc.ops).sort((a, b) => doc.ops[b].fleet - doc.ops[a].fleet), f = ctx.fmt;
  const cl = o.clusters.slice(0, 6).map((/** @type {any[]} */ c) => t('mk.opgCluster', { name: ctx.esc(c[0]), n: f(c[1]), v: f(c[2]) })).join(', ');
  return `<div class="mk-pkg" style="margin-bottom:var(--s3)"><label>${t('mk.operator')} <select id="mk-opg-op">${ops.map(x => `<option value="${ctx.esc(x)}"${x === op ? ' selected' : ''}>${ctx.esc(x)} (${f(doc.ops[x].cities)})</option>`).join('')}</select></label>
    <label><input type="radio" name="mk-opg-sort" value="demand"${S.sort === 'demand' ? ' checked' : ''}> ${t('mk.opgSortDemand')}</label><label><input type="radio" name="mk-opg-sort" value="near"${S.sort === 'near' ? ' checked' : ''}> ${t('mk.opgSortNear')}</label>
    <button type="button" class="more-rows" id="mk-opg-csv">${t('mk.opgCsv')}</button></div>
    <p>${t('mk.opgOwn', { op: ctx.esc(op), n: f(o.cities), v: f(o.fleet), trips: f(o.tripsDay), types: ctx.esc(o.types.map((/** @type {string} */ x) => t(`type.${x}`)).join(', ')) })} ${cl ? t('mk.opgClusters', { list: cl }) : ''}</p>
    ${rows.length ? `<div class="tbl" tabindex="0" role="region" aria-label="${ctx.esc(t('mk.opgTitle'))}"><table><thead><tr><th>${t('mk.city')}</th><th class="n mh">${t('mk.pop')}</th><th class="n">${t('mk.opgFleet')}</th><th class="n">${t('mk.opgTrips')}</th><th class="n mh">${t('mk.kTvd')}</th><th>${t('mk.opgNearest')}</th><th>${t('mk.opgClusterCol')}</th><th class="mh">${t('mk.opgComp')}</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${ctx.esc(r[I.name])}</td><td class="n mh">${r[I.pop] == null ? '–' : f(r[I.pop])}</td><td class="n">${f(r[I.fleetOthers])}</td><td class="n">${f(r[I.tripsDayOthers])}</td><td class="n mh">${r[I.tvdOthers] == null ? '–' : f(r[I.tvdOthers], 1)}</td><td>${r[I.nearest] ? `${ctx.esc(r[I.nearest])} (${f(r[I.nearestKm], 0)} km)` : '–'}</td><td>${r[I.cluster] ? ctx.esc(r[I.cluster]) : '–'}</td><td class="mh">${ctx.esc(r[I.competitors] || '')}</td></tr>`).join('')}</tbody></table></div>
      ${o.candidates > rows.length ? `<div class="muted small">${t('mk.opgMore', { n: f(o.candidates - rows.length) })}</div>` : ''}` : `<div class="empty">${t('mk.opgNoRows', { op: ctx.esc(op) })}</div>`}`;
}

/** Panel als HTML (Inhalt wird beim Wechsel von Anbieter oder Sortierung neu geschrieben) @param {any} ctx @param {any} doc */
export function anbieterPanel(ctx, doc) {
  const d = doc?.days?.length ? t('mk.opgDays', { a: doc.days[0], b: doc.days[1] }) : '';
  return `<div class="panel mk-noprint" id="mk-opg"><div class="panel-head"><div><h2>${t('mk.opgTitle')}</h2><div class="sub">${t('mk.opgSub', { km: ctx.fmt(doc?.clusterKm ?? 40) })} ${d}</div></div></div>
    <div id="mk-opg-body">${doc?.ops ? body(ctx, doc) : `<div class="empty">${t('mk.opgNone')}</div>`}</div><p class="muted small">${t('mk.opgNote')}</p></div>`;
}

/** Ereignisse des Panels; download(name, text, type) aus markt.js @param {HTMLElement} el @param {any} ctx @param {any} doc @param {(n: string, s: string, ty: string) => void} download */
export function wireAnbieter(el, ctx, doc, download) {
  const box = /** @type {HTMLElement|null} */ (el.querySelector('#mk-opg')); if (!box || !doc?.ops) return;
  box.onchange = (e) => { const x = /** @type {HTMLInputElement} */ (e.target); if (x.id === 'mk-opg-op') S.op = x.value; else if (x.name === 'mk-opg-sort') S.sort = x.value; else return; const b = box.querySelector('#mk-opg-body'); if (b) b.innerHTML = body(ctx, doc); };
  box.onclick = (e) => {
    if (!(/** @type {HTMLElement} */ (e.target)).closest?.('#mk-opg-csv')) return;
    const op = opOf(doc, ctx); if (!op) return; const I = F(doc), q = (/** @type {any} */ v) => (v == null ? '' : /[;"\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
    download(`mobility-pulse_weisse-flecken_${op.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.csv`, [doc.fields.join(';'), ...doc.ops[op].rows.map((/** @type {any[]} */ r) => doc.fields.map((/** @type {string} */ k) => q(r[I[k]])).join(';'))].join('\n') + '\n', 'text/csv');
  };
}
