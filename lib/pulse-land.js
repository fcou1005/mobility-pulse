// Mobility Pulse — Länder-Datenstände (28.11.2026): jedes Land Europas und Japan bekommt denselben Sammler wie Deutschland, mit eigenem
// Datenstand unter laender/<CC>/ (scripts/land.mjs). Hier die reine Rechenlogik: Gemeindegrenzen aus geoBoundaries (gbOpen, offene Lizenzen je
// Land) ins Format der deutschen Grenzen (scripts/prepare-boundaries.mjs) bringen, stabile achtstellige Schlüssel statt AGS vergeben, Regionen
// (erste Verwaltungsebene) als zweistellige Kürzel, Feiertage als calendar.json (Format lib/pulse-econ.js calendarFromApi).
// Schlüssel: '9' + 7 Ziffern (deutsche AGS beginnen mit 01–16, Bundesland-Zuordnungen über die ersten zwei Ziffern greifen deshalb nie).
// Regionen: Q…W + Buchstabe (keine Überschneidung mit den Kürzeln der Bundesländer, nicht XX = unbekannt in lib/pulse-split.js); ZZ = ohne Region.
import { geomCentroid, buildMunicipalityIndex, assignMunicipality } from './pulse-core.js';
import { LANDS } from './pulse-econ.js';

export const LAND = Object.freeze({
  version: 1,
  gbApi: 'https://www.geoboundaries.org/api/current/gbOpen',
  maxUnits: 40000, // tiefste Verwaltungsebene mit höchstens so vielen Einheiten (Gemeinden; Frankreich ≈ 35 000)
  minUnits: 2,
  refreshDays: 30, // Grenzen neu laden
  unassignedRefresh: 0.03, // Anteil der Fahrzeuge ohne Gemeinde, ab dem die Grenzen vorzeitig (höchstens einmal je Tag) neu geladen werden
  keepDays: 10, // Tagesdateien je Land (events/, cells/, incidents/ …); Deutschland unbegrenzt
  historyDays: 10,
  quant: 1e4, // Koordinaten auf 4 Nachkommastellen (≈ 10 m)
  noRegion: 'ZZ',
});
/**
 * ÖPNV-Echtzeit je Land ohne Anmeldung (GTFS-Realtime TripUpdates + statischer GTFS-Feed mit Teilabruf, Phase „oepnv“ wie in Deutschland);
 * Schweden, Finnland, Dänemark und die Schweiz brauchen einen Schlüssel und fehlen deshalb.
 */
export const OEPNV_LAND = Object.freeze({
  NO: { rt: 'https://api.entur.io/realtime/v1/gtfs-rt/trip-updates', static: 'https://storage.googleapis.com/marduk-production/outbound/gtfs/rb_norway-aggregated-gtfs.zip', headers: { 'ET-Client-Name': 'mobilitypulse-dashboard' }, source: 'Entur (NLOD 2.0, https://developer.entur.org)' },
  NL: { rt: 'https://gtfs.ovapi.nl/nl/tripUpdates.pb', static: 'https://gtfs.ovapi.nl/nl/gtfs-nl.zip', headers: {}, source: 'OVapi (gtfs.ovapi.nl, CC0 1.0)' },
});
/** ISO 3166-1 alpha-2 → alpha-3 (geoBoundaries) */
export const ISO3 = Object.freeze({
  AT: 'AUT', BE: 'BEL', BG: 'BGR', BA: 'BIH', CH: 'CHE', CY: 'CYP', CZ: 'CZE', DK: 'DNK', EE: 'EST', ES: 'ESP', FI: 'FIN', FR: 'FRA', GB: 'GBR', GR: 'GRC',
  HR: 'HRV', HU: 'HUN', IE: 'IRL', IS: 'ISL', IT: 'ITA', LI: 'LIE', LT: 'LTU', LU: 'LUX', LV: 'LVA', MT: 'MLT', NL: 'NLD', NO: 'NOR', PL: 'POL', PT: 'PRT',
  RO: 'ROU', RS: 'SRB', SE: 'SWE', SI: 'SVN', SK: 'SVK', TR: 'TUR', UA: 'UKR', JP: 'JPN',
});
const REGION_LETTERS = 'QRSTUVW';
const geomBbox = (/** @type {any} */ g) => { const a = [180, 90, -180, -90]; const walk = (/** @type {any} */ c) => { if (typeof c[0] === 'number') { if (c[0] < a[0]) a[0] = c[0]; if (c[0] > a[2]) a[2] = c[0]; if (c[1] < a[1]) a[1] = c[1]; if (c[1] > a[3]) a[3] = c[1]; } else c.forEach(walk); }; walk(g.coordinates); return a.map(v => Math.round(v * 1e5) / 1e5); };
/** Mittelpunkt [lon, lat] (lib/pulse-core.js geomCentroid liefert [lat, lon]) */
const center = (/** @type {any} */ g) => { const c = geomCentroid(g); return c ? [c[1], c[0]] : null; };
const GERMAN_STATES = new Set(LANDS);

/** Ebene aus der geoBoundaries-Liste (…/gbOpen/<ISO3>/ALL/): tiefste ADMn (n ≥ 1) mit minUnits…maxUnits Einheiten @param {any[]} list */
export function pickLevel(list, { maxUnits = LAND.maxUnits, minUnits = LAND.minUnits } = {}) {
  const lv = (x) => +(/^ADM(\d)$/.exec(String(x?.boundaryType || ''))?.[1] ?? -1);
  const ok = (Array.isArray(list) ? list : []).filter(x => lv(x) >= 1 && +x.admUnitCount >= minUnits && +x.admUnitCount <= maxUnits && (x.simplifiedGeometryGeoJSON || x.gjDownloadURL));
  return ok.sort((a, b) => lv(b) - lv(a))[0] || null;
}
/** Metadaten einer Ebene für land.json (Quelle, Lizenz, Ebene) @param {any} m */
export const levelInfo = (m) => (m ? { level: m.boundaryType || null, units: +m.admUnitCount || null, canonical: m.boundaryCanonical || null, license: m.boundaryLicense || null, licenseSource: m.licenseSource || null, source: m.boundarySource || null, year: m.boundaryYearRepresented || null, url: m.simplifiedGeometryGeoJSON || m.gjDownloadURL || null } : null);

export const normName = (/** @type {any} */ s) => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9぀-ヿ一-鿿]+/g, ' ').trim();
const fnv = (/** @type {string} */ s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return h >>> 0; };
const q = (/** @type {number} */ x) => Math.round(x * LAND.quant) / LAND.quant;
const quantGeom = (/** @type {any} */ g) => { const walk = (/** @type {any} */ c) => (typeof c[0] === 'number' ? [q(c[0]), q(c[1])] : c.map(walk)); return { type: g.type, coordinates: walk(g.coordinates) }; };
const km = (/** @type {number[]} */ a, /** @type {number[]} */ b) => { const dy = (a[1] - b[1]) * 111.2, dx = (a[0] - b[0]) * 111.2 * Math.cos(((a[1] + b[1]) / 2) * Math.PI / 180); return Math.hypot(dx, dy); };

/**
 * Stabile Schlüssel je Gemeinde: gleicher Name im Umkreis von 3 km wie im Register → derselbe Schlüssel; sonst '9' + 7 Ziffern aus dem Namen und
 * der Lage (0,1°-Raster), bei Kollision der nächste freie. reg = { cities: { key: [name, lon, lat] } } (wird ergänzt, nie gekürzt).
 * @param {{cities?: Record<string, [string, number, number]>}} reg @param {Array<{name: string, c: number[]}>} items Mittelpunkt c = [lon, lat]
 * @returns {string[]} Schlüssel in der Reihenfolge von items
 */
export function cityKeys(reg, items) {
  const cities = (reg.cities ??= {}), byName = new Map();
  for (const [k, [n, lon, lat]] of Object.entries(cities)) { const nn = normName(n); (byName.get(nn) || byName.set(nn, []).get(nn)).push({ k, c: [lon, lat] }); }
  const used = new Set(Object.keys(cities)), out = new Array(items.length);
  // erst alle bekannten zuordnen (auch wenn neue Gemeinden dazukommen, behalten die alten ihren Schlüssel)
  const todo = [];
  items.forEach((it, i) => {
    const cand = (byName.get(normName(it.name)) || []).filter(x => !x.taken && km(x.c, it.c) <= 3).sort((a, b) => km(a.c, it.c) - km(b.c, it.c))[0];
    if (cand) { cand.taken = true; out[i] = cand.k; } else todo.push(i);
  });
  todo.sort((a, b) => normName(items[a].name).localeCompare(normName(items[b].name)) || items[a].c[0] - items[b].c[0] || items[a].c[1] - items[b].c[1]);
  for (const i of todo) {
    const it = items[i]; let n = fnv(`${normName(it.name)}|${Math.round(it.c[0] * 10)}|${Math.round(it.c[1] * 10)}`) % 1e7, k = '';
    for (let tries = 0; tries < 1e7; tries++) { k = `9${String(n).padStart(7, '0')}`; if (!used.has(k)) break; n = (n + 1) % 1e7; }
    used.add(k); cities[k] = [String(it.name), q(it.c[0]), q(it.c[1])]; out[i] = k;
  }
  return out;
}
/** Kürzel je Region (sortiert nach Name, Q A … W Z, ohne XX); reg.regions = { kürzel: name } bleibt erhalten @returns {Record<string, string>} Name → Kürzel */
export function regionCodes(reg, names) {
  const regions = (reg.regions ??= {}), byName = Object.fromEntries(Object.entries(regions).map(([k, n]) => [n, k])), used = new Set(Object.keys(regions));
  const pool = [...REGION_LETTERS].flatMap(a => [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(b => a + b)).filter(c => !GERMAN_STATES.has(c) && c !== 'XX' && c !== LAND.noRegion);
  for (const n of [...new Set(names)].filter(Boolean).sort((a, b) => a.localeCompare(b))) { if (byName[n]) continue; const c = pool.find(x => !used.has(x)); if (!c) break; used.add(c); regions[c] = n; byName[n] = c; }
  return byName;
}

/**
 * geoBoundaries-Gemeinden (+ optional Regionen) → FeatureCollection im Format der deutschen Grenzen
 * (properties { ags, name, kind, state, pop }, bbox). Zerfallene Gemeinden (gleicher Schlüssel) werden zu MultiPolygon.
 * @param {any} fc Gemeinden (shapeName, shapeType) @param {any} adm1 Regionen (shapeName, null = ohne) @param {any} reg Register (cities, regions)
 */
export function boundariesFrom(fc, adm1, reg, { attribution = '', license = null, source = null, kind = null } = {}) {
  const feats = (fc?.features || []).filter((/** @type {any} */ f) => f?.geometry && /Polygon$/.test(f.geometry.type));
  const items = feats.map((/** @type {any} */ f) => ({ name: String(f.properties?.shapeName ?? '').trim() || '?', c: center(f.geometry) || [0, 0] }));
  const keys = cityKeys(reg, items);
  const regs = (adm1?.features || []).filter((/** @type {any} */ f) => f?.geometry && /Polygon$/.test(f.geometry.type)).map((/** @type {any} */ f) => ({ type: 'Feature', properties: { ags: String(f.properties?.shapeName ?? '').trim() }, bbox: geomBbox(f.geometry), geometry: f.geometry }));
  const code = regionCodes(reg, regs.map(r => r.properties.ags)), ix = regs.length ? buildMunicipalityIndex({ features: regs }) : null;
  const regionOf = (/** @type {number[]} */ c) => { if (!ix) return LAND.noRegion; const p = assignMunicipality(ix, c[1], c[0]); if (p) return code[p.ags] || LAND.noRegion; let best = null, d = Infinity; for (const r of regs) { const cc = center(r.geometry); const x = cc ? km(cc, c) : Infinity; if (x < d) { d = x; best = r; } } return best && d < 60 ? code[best.properties.ags] || LAND.noRegion : LAND.noRegion; };
  const byKey = new Map();
  feats.forEach((/** @type {any} */ f, i) => {
    const k = keys[i], g = quantGeom(f.geometry), prev = byKey.get(k);
    if (!prev) { byKey.set(k, { type: 'Feature', properties: { ags: k, name: items[i].name, kind: kind || f.properties?.shapeType || null, state: regionOf(items[i].c), pop: null }, bbox: geomBbox(g), geometry: g }); return; }
    const polys = (/** @type {any} */ x) => (x.type === 'Polygon' ? [x.coordinates] : x.coordinates);
    prev.geometry = { type: 'MultiPolygon', coordinates: [...polys(prev.geometry), ...polys(g)] }; prev.bbox = geomBbox(prev.geometry);
  });
  return { type: 'FeatureCollection', source, license, attribution, generatedAt: new Date().toISOString(), features: [...byKey.values()] };
}
/** Gemeinde an einem Punkt (Tests, Prüfung) */
export const inside = (/** @type {any} */ fc, /** @type {number} */ lat, /** @type {number} */ lon) => assignMunicipality(buildMunicipalityIndex(fc), lat, lon);

/**
 * Feiertage eines Landes als calendar.json (Format lib/pulse-econ.js): dieselben landesweiten Tage unter allen 16 Bundesland-Kürzeln, damit
 * dayType(day, null, calendar) – Gemeinden eines Länder-Datenstands haben kein Bundesland – sie als landesweite Feiertage erkennt. Ferien fehlen.
 * @param {string[]} days @param {{from: string, to: string, at?: number, source?: string}} o
 */
export function calendarDoc(days, { from, to, at = Date.now(), source = '' }) {
  const h = Object.fromEntries([...new Set(days)].filter(d => d >= from && d <= to).sort().map(d => [d, 'H']));
  return { version: 1, generatedAt: new Date(at).toISOString(), source, from, to, states: Object.fromEntries(LANDS.map(l => [l, { ...h }])) };
}

/** Anteil der Fahrzeuge und Stationen ohne Gemeinde im vorigen Lauf (latest.json sources[].counts) */
export function unassignedShare(latest) {
  let a = 0, u = 0;
  for (const s of latest?.sources || []) { const c = s?.counts || {}; a += +c.assigned || 0; u += (+c.unassigned || 0) + (+c.outside || 0); }
  return a + u ? u / (a + u) : 0;
}
/** Namen aus einem Verzeichnis, die älter als keepDays (Ortstag today) sind: Tagesdateien und -ordner 'YYYY-MM-DD…' */
export function staleDayNames(names, today, keepDays = LAND.keepDays) {
  const cut = new Date(Date.parse(`${today}T12:00:00Z`) - keepDays * 86400e3).toISOString().slice(0, 10);
  return names.filter(n => /^\d{4}-\d{2}-\d{2}/.test(n) && n.slice(0, 10) < cut);
}
