// @ts-check
// Mobility Pulse — Wetterwarnungen für die Länder (29.11.2026): MeteoAlarm (EUMETNET, CC BY 4.0, ohne Schlüssel) statt DWD. Eine Anfrage je Land
// (https://feeds.meteoalarm.org/api/v1/warnings/feeds-<Land>, CAP-Meldungen als JSON). Gebiete kommen als Polygon (Niederlande, Küstenwarnungen)
// oder als NUTS-3-Schlüssel (Frankreich u. a.); NUTS-3 wird über die Gebietsgrenzen von Eurostat GISCO (© EuroGeographics) auf die Gemeinden
// gelegt – einmal im Monat, nur die Zuordnung Gemeinde → NUTS-3 bleibt (privat im Zwischenspeicher). EMMA_ID-Gebiete ohne Polygon fehlen (Zählung im Protokoll).
// Ergebnis wie bei den DWD-Warnungen: je Gemeinde Liste { status, severity, onset, expires } für CX.addAlerts (Merkmal warn ab „moderate“ wie DWD Stufe 2).

export const WARN_LAND = Object.freeze({
  api: 'https://feeds.meteoalarm.org/api/v1/warnings/feeds-',
  nuts: 'https://gisco-services.ec.europa.eu/distribution/v2/nuts/geojson/NUTS_RG_20M_2021_4326.geojson', // alle Ebenen: Flächen NUTS 3, Namen NUTS 1–3
  nutsV: 2,
  nutsDays: 30,
  source: 'MeteoAlarm (EUMETNET, CC BY 4.0, meteoalarm.org); Gebiete NUTS 3: Eurostat GISCO, © EuroGeographics',
  slug: Object.freeze({ AT: 'austria', BA: 'bosnia-herzegovina', BE: 'belgium', CH: 'switzerland', CY: 'cyprus', CZ: 'czechia', DK: 'denmark', ES: 'spain', FI: 'finland',
    FR: 'france', GB: 'united-kingdom', GR: 'greece', HR: 'croatia', HU: 'hungary', IE: 'ireland', IS: 'iceland', IT: 'italy', LT: 'lithuania', LU: 'luxembourg', LV: 'latvia',
    NL: 'netherlands', NO: 'norway', PL: 'poland', PT: 'portugal', RO: 'romania', SE: 'sweden', SI: 'slovenia', SK: 'slovakia', UA: 'ukraine' }),
  // NUTS-Ländercodes, wo sie vom ISO-Code abweichen
  nutsCc: Object.freeze({ GB: 'UK', GR: 'EL' }),
});

/** Ring "lat,lon lat,lon …" → [[lat, lon], …] */
const ring = (/** @type {string} */ s) => String(s || '').trim().split(/\s+/).map(p => p.split(',').map(Number)).filter(p => p.length === 2 && p.every(Number.isFinite));
/** Punkt im Ring (Strahlverfahren), Punkte als [lat, lon] */
export function inRing(/** @type {number} */ lat, /** @type {number} */ lon, /** @type {number[][]} */ r) {
  let inside = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [yi, xi] = r[i], [yj, xj] = r[j]; if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside; }
  return inside;
}

/**
 * MeteoAlarm-Antwort → Meldungen { severity, onset, expires, rings, codes, kind } (nur aktuelle, nicht aufgehobene, nicht abgelaufene; englischer
 * Block, sonst der erste). severity klein geschrieben wie bei Bright Sky (minor … extreme).
 * @param {any} json @param {number} now
 */
export function parseMeteoalarm(json, now) {
  const out = [];
  for (const w of Array.isArray(json?.warnings) ? json.warnings : []) {
    const a = w?.alert; if (!a || String(a.status || '').toLowerCase() !== 'actual' || String(a.msgType || '').toLowerCase() === 'cancel') continue;
    const infos = Array.isArray(a.info) ? a.info : [], info = infos.find((/** @type {any} */ x) => /^en/i.test(x?.language || '')) || infos[0]; if (!info) continue;
    const exp = Date.parse(info.expires || ''); if (Number.isFinite(exp) && exp < now - 3 * 3600e3) continue;
    const kind = String((info.parameter || []).find((/** @type {any} */ p) => p?.valueName === 'awareness_type')?.value || '').replace(/^\d+;\s*/, '') || null;
    const rings = [], codes = [];
    for (const ar of info.area || []) { const pr = (Array.isArray(ar?.polygon) ? ar.polygon : ar?.polygon ? [ar.polygon] : []).map(ring); /* je Eintrag ein Ring, oder je Eintrag ein Punkt (dann ein Ring) */ for (const r of pr.every(x => x.length === 1) && pr.length >= 3 ? [pr.map(x => x[0])] : pr) if (r.length >= 3) rings.push(r); for (const g of ar?.geocode || []) if (g?.value) codes.push({ type: String(g.valueName || ''), code: String(g.value) }); }
    const descs = (info.area || []).map((/** @type {any} */ ar) => String(ar?.areaDesc || '')).filter(Boolean);
    out.push({ severity: String(info.severity || '').toLowerCase(), onset: info.onset || info.effective || null, expires: info.expires || null, rings, codes, kind, descs });
  }
  return out;
}

/**
 * Gemeinde → NUTS-3 aus den GISCO-Flächen (Schwerpunkt der Gemeinde in der Fläche, Multipolygone mit Löchern vereinfacht: äußerer Ring).
 * @param {Record<string, [number, number]>} centers ags → [lat, lon] @param {any} fc GeoJSON (NUTS 3) @param {string} cc ISO-Land
 */
export function nutsOf(centers, fc, cc) {
  const want = WARN_LAND.nutsCc[/** @type {keyof typeof WARN_LAND.nutsCc} */ (cc)] || cc, polys = [];
  for (const f of fc?.features || []) {
    const p = f?.properties || {}; if ((p.CNTR_CODE || String(p.NUTS_ID || '').slice(0, 2)) !== want || (p.LEVL_CODE != null && +p.LEVL_CODE !== 3)) continue;
    const g = f.geometry, parts = g?.type === 'Polygon' ? [g.coordinates] : g?.type === 'MultiPolygon' ? g.coordinates : [];
    for (const pt of parts) { const r = (pt[0] || []).map((/** @type {number[]} */ c) => [c[1], c[0]]); if (r.length >= 3) { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const [y, x] of r) { a = Math.min(a, y); b = Math.max(b, y); c = Math.min(c, x); d = Math.max(d, x); } polys.push({ id: p.NUTS_ID, r, bb: [a, b, c, d] }); } }
  }
  /** @type {Record<string, string>} */ const out = {};
  for (const [ags, [lat, lon]] of Object.entries(centers)) { const hit = polys.find(q => lat >= q.bb[0] && lat <= q.bb[1] && lon >= q.bb[2] && lon <= q.bb[3] && inRing(lat, lon, q.r)); if (hit) out[ags] = hit.id; }
  return out;
}

/** Namen der NUTS-Gebiete des Landes (alle Ebenen, Teile vor „/“ einzeln) → NUTS-Schlüssel; für Gebiete nur mit EMMA_ID und Namen (Italien: Regionen) */
export function nutsNames(/** @type {any} */ fc, /** @type {string} */ cc) {
  const want = WARN_LAND.nutsCc[/** @type {keyof typeof WARN_LAND.nutsCc} */ (cc)] || cc, out = /** @type {Record<string, string>} */ ({});
  for (const f of fc?.features || []) { const p = f?.properties || {}; if ((p.CNTR_CODE || String(p.NUTS_ID || '').slice(0, 2)) !== want || !p.NUTS_ID) continue;
    for (const n of [p.NAME_LATN, p.NUTS_NAME]) for (const v of String(n || '').split(/\s*\/\s*/)) { const k = nk(v); if (k && !(k in out)) out[k] = String(p.NUTS_ID); } }
  return out;
}
const nk = (/** @type {string} */ s) => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Meldungen auf Gemeinden legen: Polygon (Schwerpunkt darin) oder NUTS-3-Schlüssel. Rückgabe { alerts: { ags: [{ status, severity, onset, expires }] },
 * stats: { items, byPolygon, byNuts, unmapped } } – alerts passt zu CX.addAlerts(docs, alerts, { ags: ags }, now).
 * @param {any[]} items @param {Record<string, [number, number]>} centers @param {Record<string, string>} nuts
 */
export function alertsByAgs(items, centers, nuts, names = /** @type {Record<string, string>} */ ({})) {
  /** @type {Record<string, any[]>} */ const alerts = {}; let byPolygon = 0, byNuts = 0, unmapped = 0;
  const byCode = new Map(); for (const [ags, c] of Object.entries(nuts || {})) { if (!byCode.has(c)) byCode.set(c, []); byCode.get(c).push(ags); }
  for (const it of items) {
    const hit = new Set();
    for (const r of it.rings) { let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity; for (const [y, x] of r) { a = Math.min(a, y); b = Math.max(b, y); c = Math.min(c, x); d = Math.max(d, x); }
      for (const [ags, [lat, lon]] of Object.entries(centers)) if (lat >= a && lat <= b && lon >= c && lon <= d && inRing(lat, lon, r)) hit.add(ags); }
    if (hit.size) byPolygon++;
    else {
      for (const g of it.codes) if (/nuts/i.test(g.type)) for (const ags of byCode.get(g.code) || []) hit.add(ags);
      // nur EMMA_ID: Gebietsname wie ein NUTS-Gebiet (Italien: Regionen = NUTS 2) → Gemeinden, deren NUTS 3 darin liegt
      if (!hit.size) for (const d of it.descs || []) { const code = names[nk(d)]; if (code) for (const [ags, c] of Object.entries(nuts || {})) if (c && c.startsWith(code)) hit.add(ags); }
      if (hit.size) byNuts++; else unmapped++;
    }
    for (const ags of hit) (alerts[ags] ??= []).push({ status: 'actual', severity: it.severity, onset: it.onset, expires: it.expires });
  }
  return { alerts, stats: { items: items.length, byPolygon, byNuts, unmapped } };
}
