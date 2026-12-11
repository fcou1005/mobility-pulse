// @ts-check
// Mobility Pulse — Taktlücken je Haltestelle (11.12.2026, ÖPNV-9 der Arbeitsliste): „Wann fährt an einer sonst dicht bedienten Haltestelle über
// eine halbe Stunde nichts – und steht dann Sharing da?“ Karte „Lückenfüller“ für Städte.
// Fahrplan: aus der Tabelle des Zwischenspeichers (lib/pulse-oepnv-plan.js, nur Stationen in Gemeinden mit Flotte) je Tagesart (Mo–Fr, Sa, So) der
// erste Fahrplantag ab heute dieser Art, der nicht bundesweit auffällig ist (einNational). Abfahrten je Station (gleicher Name in der Gemeinde =
// eine Station, Bahnsteige zusammen; Fahrten, die hier enden, zählen nicht). Dicht bedient = tagsüber (7–19 Uhr) im Median der Stunden mindestens
// denseH Abfahrten je Stunde (Median statt Mittel seit dem ersten Live-Lauf: Haltestellen nur mit Berufsverkehr hatten sonst mittags „Lücken“ von 7 Std.). Lücke = mehr als gapMin Minuten ohne Abfahrt zwischen 5 und 24 Uhr, auch vor der ersten und nach der letzten Abfahrt.
// Sharing in der Lücke: jeder Sammler-Lauf, der in eine Lücke der heutigen Tagesart fällt, zählt die verfügbaren Fahrzeuge in radiusM um die
// Station (Fahrzeuge ohne Sperre und Reservierung, dazu buchbare Räder an Stationen ohne Fahrzeugliste); Zustand im Zwischenspeicher, keepDays Tage.
export const LUE = Object.freeze({ version: 2, gapMin: 30, fromMin: 5 * 60, toMin: 24 * 60, dayFrom: 7 * 60, dayTo: 19 * 60, denseH: 4, radiusM: 300, maxRows: 80, keepDays: 28, minObs: 3 });
export const LUE_FIELDS = Object.freeze(['station', 'lat', 'lon', 'tagesart', 'von', 'bis', 'dichte', 'beobachtet', 'mit_sharing', 'fahrzeuge']);

/**
 * Abfahrten (Minuten ab Betriebstag) je Gemeinde und Stationsname an Fahrplantag i: Map AGS → Map Name → { lat, lon, m: number[] }.
 * @param {any} P Tabelle @param {any} ix Stationsindex (st.name, st.lat, st.lon, st.a, ags) @param {number} i Tag im Fenster
 */
export function planDepartures(P, ix, i) {
  /** @type {Map<string, Map<string, { lat: number, lon: number, m: number[] }>>} */ const out = new Map();
  for (let t = 0; t < P.trips; t++) {
    if (((P.svc[P.tSvc[t]] >> i) & 1) === 0) continue;
    const p = P.tPat[t], a = P.pOff[p], e = P.pOff[p + 1];
    for (let k = a; k < e - 1; k++) {
      const q = P.pQ[k], g = ix.ags[ix.st.a[q]], nm = ix.st.name[q]; if (!g || !nm) continue;
      let G = out.get(g); if (!G) out.set(g, G = new Map()); let s = G.get(nm); if (!s) G.set(nm, s = { lat: ix.st.lat[q], lon: ix.st.lon[q], m: [] });
      s.m.push(Math.round((P.tStart[t] + P.pDt[k]) / 60));
    }
  }
  return out;
}

/** Lücken einer Station: { dichte (Abfahrten je Stunde tagsüber), gaps: [[von, bis]] } oder null, wenn nicht dicht bedient @param {number[]} mins */
export function stationGaps(mins) {
  const m = [...new Set(mins)].sort((x, y) => x - y), H = new Array((LUE.dayTo - LUE.dayFrom) / 60).fill(0);
  for (const x of m) if (x >= LUE.dayFrom && x < LUE.dayTo) H[Math.floor((x - LUE.dayFrom) / 60)]++;
  const hs = [...H].sort((x, y) => x - y), dichte = (hs[(hs.length - 1) >> 1] + hs[hs.length >> 1]) / 2;
  if (dichte < LUE.denseH) return null;
  const pts = [LUE.fromMin, ...m.filter(x => x > LUE.fromMin && x < LUE.toMin), LUE.toMin], gaps = [];
  for (let j = 1; j < pts.length; j++) if (pts[j] - pts[j - 1] > LUE.gapMin) gaps.push([pts[j - 1], pts[j]]);
  return { dichte: Math.round(dichte * 10) / 10, gaps };
}

/**
 * Lücken je Gemeinde für die drei Tagesarten: Map AGS → [[Name, lat, lon, Tagesart, von, bis, dichte]] (nach Länge × Dichte absteigend, höchstens maxRows).
 * @param {any} P @param {any} ix @param {(number|null)[]} dayIdx Fahrplantag je Tagesart (0 Mo–Fr, 1 Sa, 2 So) oder null
 */
export function planGaps(P, ix, dayIdx) {
  /** @type {Map<string, any[][]>} */ const out = new Map();
  dayIdx.forEach((i, kind) => {
    if (i == null) return;
    for (const [g, G] of planDepartures(P, ix, Number(i))) for (const [nm, s] of G) {
      const r = stationGaps(s.m); if (!r) continue;
      let L = out.get(g); if (!L) out.set(g, L = []);
      for (const [a, b] of r.gaps) L.push([nm, Math.round(s.lat * 1e5) / 1e5, Math.round(s.lon * 1e5) / 1e5, kind, a, b, r.dichte]);
    }
  });
  for (const [g, L] of out) out.set(g, L.sort((x, y) => (y[5] - y[4]) * y[6] - (x[5] - x[4]) * x[6] || (x[0] < y[0] ? -1 : 1)).slice(0, LUE.maxRows));
  return out;
}

/** Fahrplantag je Tagesart: der erste ab heute (Index todayIdx) mit dieser Art, der nicht in skip steht @param {number} days @param {number} todayIdx @param {(i: number) => number} kindOf @param {Set<number>} [skip] */
export function repDays(days, todayIdx, kindOf, skip = new Set()) {
  /** @type {(number|null)[]} */ const out = [null, null, null];
  for (let i = Math.max(0, todayIdx); i < days; i++) { const k = kindOf(i); if (out[k] == null && !skip.has(i)) out[k] = i; }
  return out;
}

/** Verfügbare Fahrzeuge je Punkt in radiusM (Gitter, damit viele Punkte × viele Fahrzeuge schnell bleiben) @param {any[]} vehicles @param {any[]} [stations] */
export function nearCounter(vehicles, stations = []) {
  const cs = 0.005, grid = new Map(), key = (/** @type {number} */ a, /** @type {number} */ b) => `${Math.floor(a / cs)}:${Math.floor(b / cs)}`;
  const put = (/** @type {number} */ lat, /** @type {number} */ lon, /** @type {number} */ n) => { const k = key(lat, lon); let l = grid.get(k); if (!l) grid.set(k, l = []); l.push([lat, lon, n]); };
  for (const v of vehicles || []) if (!v.disabled && !v.reserved && Number.isFinite(v.lat) && Number.isFinite(v.lon)) put(v.lat, v.lon, 1);
  for (const s of stations || []) { const b = +s.bookable || 0; if (b > 0 && !s.hasVehicleList && Number.isFinite(s.lat)) put(s.lat, s.lon, b); }
  return (/** @type {number} */ lat, /** @type {number} */ lon) => {
    const r = LUE.radiusM, ky = Math.cos((lat * Math.PI) / 180), a0 = Math.floor(lat / cs), b0 = Math.floor(lon / cs); let n = 0;
    for (let a = a0 - 1; a <= a0 + 1; a++) for (let b = b0 - 1; b <= b0 + 1; b++) for (const [y, x, c] of grid.get(`${a}:${b}`) || []) { const dy = (y - lat) * 111320, dx = (x - lon) * 111320 * ky; if (dy * dy + dx * dx <= r * r) n += c; }
    return n;
  };
}

const gapKey = (/** @type {string} */ ags, /** @type {any[]} */ r) => `${ags}|${r[0]}|${r[3]}|${r[4]}|${r[5]}`;
/** leerer Zustand */
export const emptyLue = () => ({ v: LUE.version, k: /** @type {Record<string, number[]>} */ ({}) });
/**
 * Beobachten: jede Lücke der Tagesart kind, in der die Minute minNow liegt, bekommt [Läufe +1, mit Sharing +1?, Fahrzeuge +n, Tag].
 * @param {any} st Zustand @param {Map<string, any[][]>} gaps @param {number} kind @param {number} minNow Minute ab Mitternacht (Ortszeit) @param {(lat: number, lon: number) => number} count @param {string} today
 */
export function observe(st, gaps, kind, minNow, count, today) {
  let n = 0;
  for (const [g, L] of gaps) for (const r of L) {
    if (r[3] !== kind || minNow < r[4] || minNow >= r[5]) continue;
    const c = count(r[1], r[2]), k = gapKey(g, r), x = (st.k[k] ??= [0, 0, 0, today]); x[0]++; if (c > 0) x[1]++; x[2] += c; x[3] = today; n++;
  }
  return n;
}
/** Alte Beobachtungen (letzter Tag vor cutDay) entfernen @param {any} st @param {string} cutDay */
export function pruneLue(st, cutDay) { for (const [k, x] of Object.entries(st.k)) if (!(x[3] >= cutDay)) delete st.k[k]; }

/** Feld luecken für oepnv/<AGS>.json oder null @param {any} st @param {string} ags @param {any[][]|undefined} rows @param {(string|null)[]} days Datum je Tagesart */
export function lueDoc(st, ags, rows, days) {
  if (!rows?.length) return null;
  return { gapMin: LUE.gapMin, denseH: LUE.denseH, radiusM: LUE.radiusM, minObs: LUE.minObs, days, fields: LUE_FIELDS, rows: rows.map(r => { const x = st.k[gapKey(ags, r)]; return [...r, x?.[0] ?? 0, x && x[0] >= LUE.minObs ? Math.round((x[1] / x[0]) * 100) / 100 : null, x && x[0] >= LUE.minObs ? Math.round((x[2] / x[0]) * 10) / 10 : null]; }) };
}
