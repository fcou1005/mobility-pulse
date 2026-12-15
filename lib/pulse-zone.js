// Zeitzone des Datenstands (Länder-Ausbau 28.11.2026). Deutschland und alle bisherigen Dateien rechnen in Europe/Berlin; ein Länder-Datenstand
// (laender/<CC>/, scripts/land.mjs) rechnet Ortstage, Ortsstunden und Tagesgänge in der Zeitzone seines Landes (Tokio: Asia/Tokyo).
// Sammler: Umgebung MP_LAND (setzt scripts/land.mjs je Land; PULSE_TZ überschreibt die Zone). Seite: ?land=<CC> in der Adresse.
// Ohne Angabe bleibt es bei Deutschland und Europe/Berlin, damit sich für den bisherigen Datenstand nichts ändert.
const g = /** @type {any} */ (globalThis);
const ask = (/** @type {any} */ z) => { if (typeof z !== 'string' || !z) return null; try { new Intl.DateTimeFormat('en', { timeZone: z }); return z; } catch { return null; } };
/** Länder mit eigenem Datenstand (ISO 3166-1 alpha-2 → IANA-Zeitzone); DE ist die Wurzel des Branches data, alle anderen liegen unter laender/<CC>/ */
export const LAND_ZONES = Object.freeze({
  DE: 'Europe/Berlin',
  AT: 'Europe/Vienna', BE: 'Europe/Brussels', BG: 'Europe/Sofia', BA: 'Europe/Sarajevo', CH: 'Europe/Zurich', CY: 'Asia/Nicosia', CZ: 'Europe/Prague',
  DK: 'Europe/Copenhagen', EE: 'Europe/Tallinn', ES: 'Europe/Madrid', FI: 'Europe/Helsinki', FR: 'Europe/Paris', GB: 'Europe/London', GR: 'Europe/Athens',
  HR: 'Europe/Zagreb', HU: 'Europe/Budapest', IE: 'Europe/Dublin', IS: 'Atlantic/Reykjavik', IT: 'Europe/Rome', LI: 'Europe/Vaduz', LT: 'Europe/Vilnius',
  LU: 'Europe/Luxembourg', LV: 'Europe/Riga', MT: 'Europe/Malta', NL: 'Europe/Amsterdam', NO: 'Europe/Oslo', PL: 'Europe/Warsaw', PT: 'Europe/Lisbon',
  RO: 'Europe/Bucharest', RS: 'Europe/Belgrade', SE: 'Europe/Stockholm', SI: 'Europe/Ljubljana', SK: 'Europe/Bratislava', TR: 'Europe/Istanbul', UA: 'Europe/Kyiv',
  JP: 'Asia/Tokyo',
});
// Seite: ?land=FR (ohne Angabe Deutschland); Sammler: Umgebung MP_LAND (scripts/land.mjs)
const fromUrl = () => { try { return typeof location !== 'undefined' && location?.search ? new URLSearchParams(location.search).get('land') : null; } catch { return null; } };
const want = String(g.PULSE_LAND || fromUrl() || (typeof process !== 'undefined' ? process.env?.MP_LAND : '') || 'DE').toUpperCase();
/** Land des Datenstands (DE = Deutschland, Wurzel des Branches data) */
export const LAND = Object.hasOwn(LAND_ZONES, want) ? want : 'DE';
/** IANA-Zeitzone des Datenstands (ohne Angabe die des Landes, Deutschland Europe/Berlin) */
export const ZONE = ask(g.PULSE_TZ) || ask(typeof process !== 'undefined' ? process.env?.PULSE_TZ : null) || LAND_ZONES[LAND];
/** Pfad des Datenstands relativ zur Wurzel des Branches data ('' = Deutschland) */
export const landRoot = (cc = LAND) => (cc && cc !== 'DE' && Object.hasOwn(LAND_ZONES, cc) ? `laender/${cc}/` : '');

const PARTS = new Map();
const partsFmt = (/** @type {string} */ tz) => PARTS.get(tz) || PARTS.set(tz, new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })).get(tz);
/**
 * Wert je Viertelstunde (UTC) und Zeitzone zwischenspeichern (Runde AI): Zeitumstellungen und Stundengrenzen aller Zonen hier liegen auf vollen
 * Viertelstunden, innerhalb einer bleibt das Ergebnis gleich. Die Prognose rief offsetMs für Tausende Termine auf (Profil 15.12.2026: 0,5 s bei
 * vierfach gebremster CPU), die Disposition hourOf ebenso (0,3 s).
 * @template T
 * @param {(ms: number, tz: string) => T} fn
 * @returns {(ms: number, tz?: string) => T}
 */
export function perQuarter(fn) {
  const memo = new Map();
  return (ms, tz = ZONE) => {
    if (typeof ms !== 'number') return fn(/** @type {any} */ (ms), tz); // AK-4: Date oder Text wie vor Runde AI direkt rechnen, nicht merken (Text ergäbe NaN als gemeinsamen Schlüssel)
    let m = memo.get(tz); if (!m) memo.set(tz, (m = new Map()));
    const q = Math.floor(ms / 900e3); let v = m.get(q);
    if (v === undefined) { v = fn(ms, tz); if (m.size > 2e4) m.clear(); m.set(q, v); }
    return v;
  };
}
/** Abstand Ortszeit − UTC in ms zum Zeitpunkt ms (Berlin: +1 h im Winter, +2 h im Sommer; Tokio: +9 h) */
export const offsetMs = perQuarter((ms, tz) => {
  const p = Object.fromEntries(partsFmt(tz).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute) - Math.floor(ms / 60e3) * 60e3;
});
/**
 * Mögliche Abstände Ortszeit − UTC um einen UTC-Zeitpunkt g (±12 h), kleinerer zuerst: Berlin [1 h, 2 h] (wie die früheren festen Versuche
 * „+01:00, dann +02:00“), Tokio [9 h]. Für Ortszeit → UTC: g = dieselbe Uhrzeit als UTC gelesen, Kandidat t = g − Abstand.
 * @returns {number[]}
 */
export function offsetsAround(/** @type {number} */ g, tz = ZONE) {
  const a = offsetMs(g - 43200e3, tz), b = offsetMs(g + 43200e3, tz);
  return a === b ? [a] : [Math.min(a, b), Math.max(a, b)];
}
