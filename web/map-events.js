// @ts-check
// Mobility Pulse — Kartenebene „Veranstaltungen“ (7.12.2026): Orte mit Terminen in den nächsten 48 Stunden (Programmseiten, Heimspiele, gepflegte
// Liste; Ort über lib/pulse-event-places.js placeEvents), je Ort ein Hinweis zur Disposition: verfügbare Fahrzeuge ≤ 500 m (je Anbieter) gegen den
// Schnitt der Gemeinde, Ende des Termins (Abreise) und die bisher gemessene Wirkung an diesem Ort (veranstaltungen.json wirkung, Sammler).
// Nachgeladen von app-map.js, sobald „Veranstaltungen“ angehakt ist; die Dateien kommen über denselben Cache wie die Prognose.
import * as CX from './pulse-context.js';
import * as EP from './pulse-event-places.js';
import { t } from './i18n.js';
import { $, esc, fmt, state } from './app-core.js';
import { cached } from './app-load.js';
import { ZONE } from './pulse-zone.js';

/* global L */
const pin = (/** @type {boolean} */ low) => `<svg viewBox="0 0 22 22" width="22" height="22" aria-hidden="true"><rect x="2" y="4" width="18" height="16" rx="3" fill="var(--panel)" stroke="var(--fg)" stroke-width="2"/><path d="M2 9.5h18M7 2v4M15 2v4" stroke="var(--fg)" stroke-width="2" stroke-linecap="round"/><circle cx="11" cy="14.6" r="2.8" fill="${low ? 'var(--warn)' : 'var(--accent)'}"/></svg>`;
const day = (/** @type {string} */ s) => new Intl.DateTimeFormat(document.documentElement.lang || 'de', { weekday: 'short', day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(`${s.slice(0, 10)}T12:00:00Z`));
const clock = (/** @type {number} */ ms) => new Intl.DateTimeFormat(document.documentElement.lang || 'de', { hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(new Date(ms));
const title = (/** @type {any} */ e) => String(e.titel || '').replace(/ \([^)]*(?:Anstoß|kick-off)[^)]*\)$/i, '');

let seq = 0;
/**
 * @param {{ vehicles: any[]|null }} o – Fahrzeuge der Karte (gefiltert wie gezeigt); null in Ebenen ohne Einzelfahrzeuge
 */
export async function renderEventLayer({ vehicles }) {
  const my = ++seq, layer = state.layers.events; layer.clearLayers();
  const [vr, sr, cr] = await Promise.all([cached('veranstaltungen.json'), cached('sport.json'), cached('ereignisse.json')]);
  if (my !== seq || !$('#chk-events')?.checked) return;
  const vd = vr.ok ? vr.json : null, sp = sr.ok ? sr.json : null, now = Date.now();
  const list = CX.eventList({ sport: sp, venues: vd, curated: cr.ok ? cr.json?.ereignisse || [] : [], now, pastDays: 1, aheadDays: 3 })
    .filter(e => (e.endMs ?? 0) >= now && e.beginn <= now + EP.PLACES.aheadH * 3600e3);
  const placed = EP.placeEvents(list, { sport: sp, venues: vd }), by = new Map();
  for (const e of placed) { let g = by.get(e.key); if (!g) by.set(e.key, g = { key: e.key, lat: e.lat, lon: e.lon, place: e.place, cap: e.cap, ags: e.ags[0] || null, ev: [] }); g.ev.push(e); }
  const scope = state.scope !== 'DE' ? state.scope : null, muni = scope ? state.latest?.municipalities?.[scope] : null;
  const avail = (vehicles || []).filter(v => !v.disabled && !v.reserved), eff = vd?.wirkung?.orte || {};
  const lows = /** @type {string[]} */ ([]); let n = 0;
  // mit gewählter Gemeinde nur ihre Orte (die Karte zeigt nur sie; die Legende zählt sonst ganz Deutschland)
  for (const g of by.values()) {
    if (scope && g.ags !== scope) continue;
    const s = vehicles ? EP.supplyNear(g, avail, { areaKm2: muni?.areaKm2 ?? null, inScope: avail.length }) : null;
    if (s?.low) lows.push(g.place);
    n++;
    const rows = g.ev.slice(0, 4).map((/** @type {any} */ e) => `<li>${esc(e.noTime === 3 ? `${day(e.von)} ≈ ${clock(e.beginn)} (${t('app.evTypical')})` : e.noTime ? `${day(e.von)}, ${t('app.evNoTime')}` : `${day(e.von)} ${clock(e.beginn)}`)}: ${esc(title(e))}</li>`).join('');
    const last = g.ev.filter((/** @type {any} */ e) => !e.noTime || e.noTime === 3).sort((/** @type {any} */ a, /** @type {any} */ b) => (b.endMs ?? 0) - (a.endMs ?? 0))[0];
    const sup = !vehicles ? `<p>${t('app.evNoPositions')}</p>`
      : `<p>${t(s?.low ? 'app.evSupplyLow' : 'app.evSupply', { n: `<b>${fmt(s?.n ?? 0)}</b>`, r: fmt(EP.PLACES.radiusM), ops: Object.entries(s?.ops || {}).sort((a, b) => b[1] - a[1]).map(([o, k]) => `${esc(o)} ${fmt(k)}`).join(' · ') || '–', ref: s?.ref == null ? '–' : fmt(Math.round(s.ref)) })}</p>`;
    const end = last ? `<p>${t('app.evLeave', { at: esc(last.bis.slice(11, 16)) })}</p>` : '';
    const w = eff[g.key];
    const was = w ? `<p class="muted">${t(w[0] === 1 ? 'app.evMeasured1' : 'app.evMeasured', { eff: esc(EP.effectText(w[1], fmt)), n: fmt(w[0]), ist: fmt(w[3]), base: fmt(Math.round(w[4])), last: esc(day(w[5])) })}</p>` : '';
    L.marker([g.lat, g.lon], { icon: L.divIcon({ className: 'ev-mk', html: pin(!!s?.low), iconSize: [22, 22], iconAnchor: [11, 11] }), keyboard: true, title: g.place, alt: g.place, zIndexOffset: 500 })
      .bindPopup(`<b>${esc(g.place)}</b>${g.cap ? ` (${t('app.evCap', { cap: fmt(g.cap) })})` : ''}<ul class="ev-list">${rows}</ul>${g.ev.length > 4 ? `<p class="muted">${t('app.evMore', { n: fmt(g.ev.length - 4) })}</p>` : ''}${sup}${end}${was}`, { maxWidth: 320 })
      .addTo(layer);
  }
  const lg = $('#map-legend'); if (!lg) return;
  lg.querySelector('[data-ev]')?.remove();
  const span = document.createElement('span'); span.dataset.ev = '1';
  span.innerHTML = `<i class="ev-key" aria-hidden="true">${pin(false)}</i>${n ? t(lows.length ? 'app.evLegendLow' : n === 1 ? 'app.evLegend1' : 'app.evLegend', { n: fmt(n), low: lows.slice(0, 3).map(esc).join(', ') }) : t('app.evLegendNone')}`;
  lg.appendChild(span);
}
