// Startausschnitt der Karten (Länder-Ausbau 28.11.2026): Deutschland fest wie bisher; ein Länder-Datenstand (?land=FR) aus den Mittelpunkten
// seiner Gemeinden mit Angebot (Kern um den Median, ohne Übersee). Die Gemeinden liefert app-core.js über homeSource (Startseite, latest.json).
import { LAND } from './pulse-zone.js';

let src = () => null;
/** Quelle der Gemeinden (latest.municipalities) setzen @param {() => any} fn */
export const homeSource = (fn) => { src = fn; };
/** Karte auf das Land einstellen @param {any} map Leaflet-Karte */
export function homeView(map) {
  if (LAND === 'DE') return map.setView([51.1, 10.4], 6);
  const cs = Object.values(src() || {}).filter((/** @type {any} */ m) => m.c && Object.keys(m.operators || {}).length).map((/** @type {any} */ m) => m.c);
  if (!cs.length) return map.setView(LAND === 'JP' ? [36.2, 138.3] : [50, 10], 5);
  const med = (/** @type {number} */ k) => cs.map(c => c[k]).sort((a, b) => a - b)[cs.length >> 1], la = med(0), lo = med(1);
  const core = cs.filter(c => Math.abs(c[0] - la) < 12 && Math.abs(c[1] - lo) < 18);
  return core.length > 1 ? map.fitBounds(core.map(c => [c[0], c[1]]), { padding: [16, 16], maxZoom: 12 }) : map.setView(core[0] || cs[0], 11);
}
