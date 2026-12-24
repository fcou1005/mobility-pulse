// Mobility Pulse — Ansicht „Länder“ (Auswerten): alle Länder nebeneinander. Seit 28.11.2026 hat jedes Land einen vollen Datenstand
// (laender/<CC>/, scripts/land.mjs) und ist über den Filter „Land“ in allen Ansichten wählbar; hier stehen sie im Überblick (welt/index.json
// in der Wurzel) mit Sprung in das Land. Tokio (stationsgebundene Leihräder, Phase „tokio“) bleibt als eigener Abschnitt darunter.
import { VEHICLE_TYPE_LABEL } from './pulse-core.js';
import { t, tMap, lang, dateFmt } from './i18n.js';
import { renderTokio } from './tokio.js';

const TYPE = tMap('type', VEHICLE_TYPE_LABEL);
const STYLE = `
.wl-ov tbody tr.on th,.wl-ov tbody tr.on td{background:color-mix(in srgb,var(--accent) 9%,transparent)}
.wl-ov a.wl-land{font-weight:500;color:var(--fg)}
.wl-ov tbody th,.wl-ov tbody td{vertical-align:top}.wl-ov tbody th{text-align:left}.wl-ov td:nth-child(3){min-width:10rem}.wl-ov td:last-child{white-space:nowrap}
.wl-sec{margin-top:var(--s5)}
.wl-err{color:var(--muted);font-size:.75rem}
`;
let cssDone = false;
const css = () => { if (cssDone || typeof document === 'undefined') return; cssDone = true; const s = document.createElement('style'); s.textContent = STYLE; document.head.appendChild(s); };
const cname = (/** @type {string} */ cc) => { try { return new Intl.DisplayNames([lang()], { type: 'region' }).of(cc) || cc; } catch { return cc; } };
const at = (/** @type {number} */ ms, /** @type {string} */ tz) => (ms ? dateFmt({ dateStyle: 'medium', timeStyle: 'short', timeZone: tz || 'Europe/Berlin' }).format(new Date(ms)) : '–');
const typesText = (/** @type {any} */ ctx, /** @type {Record<string, number>} */ ty) => Object.entries(ty || {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${TYPE[k] || k} ${ctx.fmt(n)}`).join(', ') || '–';
/** Adresse derselben Seite mit anderem Land (Gebiet und Anbieter fallen weg) @param {string} cc @param {string} view */
const landHref = (cc, view) => { const q = new URLSearchParams(location.search); if (cc === 'DE') q.delete('land'); else q.set('land', cc); for (const k of ['scope', 'ags', 'op']) q.delete(k); const s = q.toString(); return `${location.pathname}${s ? `?${s}` : ''}#${view}`; };

/** Deutschland aus latest.json (Ansicht in Deutschland) für den Überblick, falls welt/index.json es noch nicht führt @param {any} latest */
function germany(latest) {
  if (!latest?.totals) return null;
  let avail = 0; /** @type {Record<string, number>} */ const types = {};
  for (const [ty, v] of Object.entries(latest.totals)) { const n = /** @type {any} */ (v)?.available; if (Number.isFinite(n)) { avail += n; types[ty] = n; } }
  const ops = new Set(), munis = Object.values(latest.municipalities || {});
  for (const m of munis) for (const o of Object.keys(/** @type {any} */ (m).operators || {})) ops.add(o);
  return { land: 'DE', avail, types, cities: munis.filter((/** @type {any} */ m) => Object.keys(m.operators || {}).length).length, ops: ops.size, at: latest.at || null, tz: 'Europe/Berlin' };
}

/** @param {any} ctx @param {any} ix */
function overview(ctx, ix) {
  const esc = ctx.esc, here = ctx.CFG.LAND || 'DE';
  const list = ix.countries.filter((/** @type {any} */ c) => c.at);
  if (!list.some((/** @type {any} */ c) => c.land === 'DE') && here === 'DE') { const de = germany(ctx.state?.latest); if (de) list.push(de); }
  const rows = list.sort((a, b) => (b.avail || 0) - (a.avail || 0));
  const tr = (/** @type {any} */ c) => `<tr class="${c.land === here ? 'on' : ''}"><th scope="row"><a class="wl-land" href="${esc(landHref(c.land, 'live'))}"${c.land === here ? ' aria-current="true"' : ''}>${esc(cname(c.land))}</a></th>`
    + `<td class="n">${ctx.fmt(c.avail)}</td><td>${esc(typesText(ctx, c.types))}</td><td class="n">${ctx.fmt(c.cities)}</td><td class="n">${ctx.fmt(c.ops)}</td>`
    // Auslastung (welt/index.json use, 2.12.2026): Mikromobilität, Fahrtbeginne je Tag und je verfügbarem Fahrzeug, Wachstum 7 Tage gegen die 7 davor
    + `<td class="n">${c.use ? ctx.fmt(c.use.tripsDay) : '–'}</td><td class="n">${c.use?.perVeh != null ? ctx.fmt(c.use.perVeh, 2) : '–'}</td><td class="n">${c.use?.growth != null ? `${c.use.growth > 0 ? '+' : c.use.growth < 0 ? '−' : ''}${ctx.fmt(Math.abs(c.use.growth * 100), 1)} %` : '–'}</td>`
    + `<td class="n">${c.listed != null ? `${ctx.fmt(c.ok ?? 0)} / ${ctx.fmt(c.listed)}` : '–'}</td><td>${esc(at(c.at, c.tz))}</td>`
    + `<td>${c.land === 'DE' ? 'BKG VG250' : c.grenzen?.level ? esc(`geoBoundaries ${c.grenzen.level}`) : '–'}${c.error || c.grenzen?.error ? `<div class="wl-err">${esc(String(c.error || c.grenzen.error).slice(0, 160))}</div>` : ''}</td>`
    + `<td>${c.pt ? `<a href="${esc(landHref(c.land, 'oepnv'))}" title="${esc(c.pt.source || '')}">${c.pt.cities ? esc(t('wl.ptCities', { n: ctx.fmt(c.pt.cities) })) : esc(t('wl.ptNone'))}</a>` : '–'}</td>`
    + `<td><a href="${esc(landHref(c.land, 'live'))}">${t('wl.goLive')}</a> · <a href="${esc(landHref(c.land, 'prognose'))}">${t('wl.goForecast')}</a> · <a href="${esc(landHref(c.land, 'staedte'))}">${t('wl.goCities')}</a></td></tr>`;
  return `<h3 class="cmp-h3">${t('wl.ovTitle')}</h3><p class="muted small">${t('wl.ovNote2', { n: ctx.fmt(rows.length) })} ${t('wl.useNote')}</p><div class="tbl wl-ov" tabindex="0" role="region" aria-label="${esc(t('wl.ovTitle'))}"><table><thead><tr><th>${t('wl.colLand')}</th><th class="n">${t('wl.colAvail')}</th><th>${t('wl.colTypes')}</th><th class="n">${t('wl.colCities')}</th><th class="n">${t('wl.colOps')}</th><th class="n">${t('wl.colTrips')}</th><th class="n">${t('wl.colPerVeh')}</th><th class="n">${t('wl.colGrowth')}</th><th class="n">${t('wl.colSources')}</th><th>${t('wl.colAt')}</th><th>${t('wl.colBounds')}</th><th>${t('wl.colPt')}</th><th>${t('wl.colOpen')}</th></tr></thead><tbody>${rows.map(tr).join('')}</tbody></table></div>`;
}

/** Panel zeichnen (Ansicht „Länder“) @param {HTMLElement} el @param {any} ctx */
export async function renderWelt(el, ctx) {
  if (!el) return;
  css();
  if (!el.dataset.wlDone) el.innerHTML = `<div class="empty">${t('wl.loading')}</div>`;
  let ix = null; try { const r = await ctx.getJson(`${ctx.CFG.ROOT || ctx.CFG.DATA}welt/index.json`, { timeout: 60000 }); ix = r?.ok ? r.json : null; } catch { ix = null; }
  if (!ix?.countries?.length) { el.innerHTML = `<div class="panel"><div class="panel-head"><div><h2>${t('wl.ovTitle')}</h2></div></div><div class="empty">${t('wl.none')}</div></div>`; return; }
  el.dataset.wlDone = '1';
  el.innerHTML = `<div class="panel">${overview(ctx, ix)}</div><div class="panel wl-sec" data-wl-tokio></div>`;
  const tk = el.querySelector('[data-wl-tokio]'); if (tk) renderTokio(/** @type {HTMLElement} */ (tk), ctx);
}
