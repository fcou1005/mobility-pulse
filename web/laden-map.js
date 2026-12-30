// @ts-check
// Mobility Pulse — Ladestationen auf Karten (30.12.2026, LD-8): Marker und Popups für die Ansicht „Laden“, die Übersichtskarte (app-map.js) und die
// Disposition (ops-plan.js). Von den beiden Karten erst geladen, wenn die Ebene angehakt ist.
import { dateFmt, ensureI18n, t } from './i18n.js';
import { LAND, ZONE } from './pulse-zone.js';
import { SITE, siteNow } from './pulse-laden-orte.js';
import { ENERGIE_LANDS, loadEnergie } from './laden-data.js';

const CLS = ['hpc', 'dc', 'ac'], STATES = ['free', 'full', 'broken', 'unknown'], COLOR = { free: '--ok', full: '--warn', broken: '--bad', unknown: '--muted' };
export const css = (/** @type {string} */ v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
export const route = (/** @type {any[]} */ r) => `https://www.google.com/maps/dir/?api=1&destination=${r[SITE.lat]},${r[SITE.lon]}`;
const partsTxt = (/** @type {any[]} */ r, /** @type {Function} */ f) => CLS.filter(c => r[SITE[c]]).map(c => t('lad.part', { cls: t(`lad.cls_${c}`), busy: f(r[SITE[c] + 1]), n: f(r[SITE[c]]) })).join('<br>');
const KEY_CSS = '.lad-k{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:-1px;border:3px solid var(--c);box-sizing:border-box}.lad-k.free{background:var(--c)}.lad-k.broken{border-style:dashed;border-width:2px}';
/** Schlüssel der Legende: Form und Farbe je Zustand; ring = alle hohl (auf Karten mit Fahrzeugpunkten) */
export function stateKeys(ring = false) {
  if (!document.getElementById('lad-k-css')) { const s = document.createElement('style'); s.id = 'lad-k-css'; s.textContent = KEY_CSS; document.head.appendChild(s); }
  return STATES.map(k => `<span><i class="lad-k ${ring && k === 'free' ? 'ring' : k}" style="--c:var(${COLOR[k]})"></i>${t(`lad.st_${k}`)}</span>`).join('');
}

/** Standorte als Kreise auf eine Ebene, große zuerst (kleine bleiben anklickbar); gibt die gezeichneten Punkte zurück
 * ring: als Ebene über Fahrzeugen kleiner und hohl, damit die Fahrzeugpunkte (gefüllt) erkennbar bleiben
 * @param {any} Lf @param {any} layer @param {any[][]} rows @param {string[]} ops @param {{ esc: (s: any) => string, fmt: Function, shown?: (r: any[]) => boolean, ring?: boolean }} o */
export function addSites(Lf, layer, rows, ops, { esc, fmt: f, shown, ring = false }) {
  const pts = /** @type {[number, number][]} */ ([]), st = Object.fromEntries(STATES.map(k => [k, css(COLOR[k])])), panel = css('--panel');
  for (const r of [...rows].sort((a, b) => siteNow(b).n - siteNow(a).n)) {
    if (shown && !shown(r)) continue;
    const x = siteNow(r), c = st[x.state];
    const full = x.state === 'free' && !ring, radius = ring ? 3 + Math.min(4, Math.sqrt(x.n)) : 4 + Math.min(9, Math.sqrt(x.n) * 1.6);
    Lf.circleMarker([r[SITE.lat], r[SITE.lon]], { radius, color: c, weight: full ? 1.5 : ring ? 2.5 : 3, dashArray: x.state === 'broken' ? '3 3' : null, fillColor: full ? c : panel, fillOpacity: full ? 0.75 : 0.6 }).addTo(layer)
      .bindPopup(`<b>${esc(r[SITE.name] || ops[r[SITE.op]])}</b><br>${esc(ops[r[SITE.op]])}<br>${partsTxt(r, f)}${x.broken ? `<br>${t('lad.nBroken', { n: f(x.broken) })}` : ''}${x.unknown ? `<br>${t('lad.nUnknown', { n: f(x.unknown) })}` : ''}<br><a href="${route(r)}" target="_blank" rel="noopener">${t('lad.route')}</a>`);
    pts.push([r[SITE.lat], r[SITE.lon]]);
  }
  return pts;
}

/** gewähltes Gebiet als Schlüssel der Ladestationen; in Frankreich heißen die Gemeinden dort nach INSEE, im Datenstand nicht: Abgleich über den Namen
 * @param {any} ctx @param {any} L lage.json @param {any} G gemeinden.json @returns {string} */
export function scopeAgs(ctx, L, G) {
  const s = ctx.state.scope; if (!s || s === 'DE') return 'DE'; if (LAND === 'DE' || L.g?.[s]) return s;
  const size = (/** @type {string} */ a) => Object.values(L.g?.[a] || {}).reduce((n, /** @type {any} */ r) => n + r[0], 0);
  const n = String(ctx.muniName(s)).toLowerCase(), hit = Object.entries(G?.g || {}).filter(([, /** @type {any} */ x]) => x[0].toLowerCase() === n).sort((a, b) => size(b[0]) - size(a[0]))[0]; return hit ? hit[0] : 'DE';
}
/** Datei der Standorte: je Bundesland bzw. Département */
export const siteFile = (/** @type {string} */ ags) => `laden/orte/${/^97/.test(ags) ? ags.slice(0, 3) : ags.slice(0, 2)}.json`;

/**
 * Ladestationen der gewählten Gemeinde auf eine Ebene zeichnen. current() prüft nach dem Laden, ob die Ebene noch gewünscht ist.
 * Rückgabe: Legende als HTML ('' = Land ohne Ladedaten, null = überholt).
 * @param {{ Lf: any, layer: any, ctx: any, current: () => boolean }} o
 */
export async function chargeLayer({ Lf, layer, ctx, current }) {
  if (!ENERGIE_LANDS.includes(LAND)) return '';
  const [L, G] = await Promise.all([loadEnergie(ctx, 'laden/lage.json'), loadEnergie(ctx, 'laden/gemeinden.json'), ensureI18n(['laden'])]);
  if (!current()) return null;
  if (!L) return `<span>${t('lad.none')}</span>`;
  const ags = scopeAgs(ctx, L, G);
  if (ags === 'DE') return `<span>${t('lad.mapPick')}</span>`;
  const D = await loadEnergie(ctx, siteFile(ags));
  if (!current()) return null;
  const rows = (D?.o || []).filter((/** @type {any[]} */ r) => r[SITE.ags] === ags);
  layer.clearLayers();
  if (!rows.length) return `<span>${t(D && !D.fertig ? 'lad.building' : 'lad.noSites')}</span>`;
  addSites(Lf, layer, rows, D.op, { ...ctx, ring: true });
  return `<span>${t('lad.mapKey', { at: dateFmt({ hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(new Date(D.at)) })}</span>${stateKeys(true)}`;
}
