// Mobility Pulse – Orte der Veranstaltungen und ihre Wirkung je Ort (7.12.2026).
// placeEvents: Koordinate je Termin aus CX.eventList (Karte „Veranstaltungen“ in web/map-events.js, Wirkung je Ort im Sammler).
//   Programmseite → Spielort (veranstaltungen.json), Heimspiel → Stadion (Länder: Verein aus Wikidata in sport.json; Deutschland: größtes
//   Fußballstadion der Gemeinde, nur 1./2. Bundesliga, DFB-Pokal, Champions League – Drittligisten spielen oft im kleineren Stadion),
//   gepflegter Eintrag → Spielort gleichen Namens in derselben Gemeinde. Ohne Ort entfällt der Termin hier (die Prognose zählt ihn weiter).
// venueEffects: Fahrtbeginne in den 250-m-Zellen ≤ 500 m um den Ort (cells/<Tag>/<Land>.json, Bänder lib/pulse-track-rules.js BANDS) in den
//   Bändern, die das Fenster Beginn − 1 h bis Ende + 1 h berühren, gegen den Median derselben Bänder an Tagen derselben Art (Werktag bzw.
//   Wochenende) ohne Termin an diesem Ort. Grenzen: Bänder sind 3–6 h breit (die Wirkung verdünnt sich), Zellwerte unter 3 Fahrten je Band sind in
//   der Veröffentlichung unterdrückt (Grundlinie eher zu niedrig), ohne Fahrzeuge vor Ort kann keine Fahrt beginnen (Angebot begrenzt die Wirkung).
import { BANDS, CELL_LAT, CELL_LON } from './pulse-track-rules.js';
import { distM } from './pulse-geo-proj.js';
import { matchClub } from './pulse-sport-land.js';

export const PLACES = Object.freeze({ radiusM: 500, snapM: 1500, minCap: 5000, deLeagues: /^(bl1|bl2|dfb|ucl)$/, days: 14, minBase: 5, minBaseDays: 2, aheadH: 48 });
const STADIUM = /fußballstadion|stadion|stadium|football/i, GONE = /zerstört|destroyed|demolished/i;
const norm = (/** @type {any} */ s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const hourOfLocal = (/** @type {string} */ s) => +String(s).slice(11, 13) + +String(s).slice(14, 16) / 60;

/**
 * Ort je Termin. list = CX.eventList(...), sport = sport.json, venues = veranstaltungen.json.
 * Rückgabe [{ ...e, lat, lon, key, vid, place, cap }] – key: Spielort-ID (Wikidata) oder 'club:<QID>' (Stadion ohne Spielort in der Liste).
 * @param {any[]} list @param {{ sport?: any, venues?: any }} [o]
 */
export function placeEvents(list, { sport = null, venues = null } = {}) {
  /** @type {any[]} */ const V = (venues?.venues || []).filter((/** @type {any} */ v) => Number.isFinite(v.lat) && Number.isFinite(v.lon));
  const byId = new Map(V.map(v => [v.id, v])), rows = new Map((venues?.events || []).map((/** @type {any[]} */ r) => [r[0], r]));
  const stadiumIn = new Map();
  for (const v of V) if (v.ags && STADIUM.test(v.types || '') && !GONE.test(v.types || '') && (v.cap || 0) >= PLACES.minCap) { const o = stadiumIn.get(v.ags); if (!o || v.cap > o.cap) stadiumIn.set(v.ags, v); }
  const land = sport?.source === 'openfootball', clubs = land ? (sport.clubs || []).map((/** @type {any} */ c) => ({ ...c, keys: new Set(c.keys) })) : [], searched = land ? sport.searched || {} : {};
  const snap = (/** @type {number} */ lat, /** @type {number} */ lon) => { let best = null, bd = /** @type {number} */ (PLACES.snapM); for (const v of V) { const d = distM(lat, lon, v.lat, v.lon); if (d < bd) { bd = d; best = v; } } return best; };
  const out = [];
  for (const e of list || []) {
    let v = null, lat = NaN, lon = NaN, key = null, place = '';
    if (e.src === 'ort') v = byId.get(rows.get(e.id)?.[3]) || null;
    else if (e.src === 'sport') {
      const home = String(e.titel || '').split(' – ')[0].trim();
      if (land) {
        const s = searched[home]?.qid ? searched[home] : matchClub(home, clubs);
        if (s && Number.isFinite(s.lat) && Number.isFinite(s.lon)) { lat = s.lat; lon = s.lon; v = snap(lat, lon); key = `club:${s.qid}`; place = home; }
      } else if (PLACES.deLeagues.test(e.liga || '')) v = stadiumIn.get(e.ags[0]) || null;
    } else if (e.ort && e.ags.length === 1) {
      const n = norm(e.ort).replace(/ /g, ''), vn = (/** @type {any} */ x) => norm(x.name).replace(/ /g, ''); // „Schleyer-Halle“ = „Schleyerhalle“
      if (n.length >= 4) v = V.find(x => x.ags === e.ags[0] && (vn(x) === n || (n.length >= 6 && vn(x).length >= 6 && (vn(x).includes(n) || n.includes(vn(x)))))) || null;
    }
    if (v) { lat = v.lat; lon = v.lon; key = v.id; place = v.name; }
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !key) continue;
    out.push({ ...e, lat, lon, key, vid: v?.id ?? null, place, cap: e.cap ?? v?.cap ?? null });
  }
  return out;
}

/** Zellen (250-m-Raster, Schlüssel wie cells/*.json) mit Mittelpunkt ≤ r Meter um den Punkt */
export function cellsNear(/** @type {number} */ lat, /** @type {number} */ lon, r = PLACES.radiusM) {
  const i0 = Math.round(lat / CELL_LAT), j0 = Math.round(lon / CELL_LON), di = Math.ceil(r / (CELL_LAT * 111320)) + 1, dj = Math.ceil(r / (CELL_LON * 111320 * Math.cos((lat * Math.PI) / 180))) + 1, out = [];
  for (let i = i0 - di; i <= i0 + di; i++) for (let j = j0 - dj; j <= j0 + dj; j++) if (distM(lat, lon, i * CELL_LAT, j * CELL_LON) <= r) out.push(`${i}:${j}`);
  return out;
}
/** Bänder (BANDS-IDs), die das Fenster Beginn − 1 h bis Ende + 1 h berühren; null bei Terminen ohne Uhrzeit oder über Mitternacht hinaus */
export function windowBands(/** @type {any} */ e) {
  if (e.noTime || !e.von || !e.bis) return null;
  const h0 = hourOfLocal(e.von) - 1, h1 = e.bis.slice(0, 10) > e.von.slice(0, 10) ? 24 : hourOfLocal(e.bis) + 1;
  return BANDS.filter(b => b.to > h0 && b.from < h1).map(b => b.id);
}
const median = (/** @type {number[]} */ a) => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : NaN; };
const weekend = (/** @type {string} */ day) => [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());

/**
 * Wirkung je Ort. placed = placeEvents(...) (vergangene Termine), days = [{ day, munis }] (cells/<Tag>/*.json zusammengeführt, nur vollständige Tage).
 * Rückgabe { [key]: [n, Median, Max, Ist (Median), Grundlinie (Median), letzter Tag] } – Anteile (0,25 = +25 %), nur Orte mit mindestens einem Termin,
 * dessen Grundlinie ≥ minBase Fahrten aus ≥ minBaseDays Tagen hat. holidays: Feiertage (zählen wie Wochenende).
 * @param {any[]} placed @param {Array<{ day: string, munis: Record<string, Record<string, number[]>> }>} days @param {{ holidays?: Set<string>|null }} [o]
 */
/** Ortsstunden des Fensters Beginn − 1 h bis Ende + 1 h (ganze Stunden, die es berührt); null ohne Uhrzeit */
export function windowHours(/** @type {any} */ e) {
  if (e.noTime || !e.von || !e.bis) return null;
  const h0 = Math.max(0, Math.floor(hourOfLocal(e.von) - 1)), h1 = e.bis.slice(0, 10) > e.von.slice(0, 10) ? 23 : Math.min(23, Math.ceil(hourOfLocal(e.bis) + 1) - 1);
  return h1 >= h0 ? Array.from({ length: h1 - h0 + 1 }, (_, i) => h0 + i) : null;
}
/**
 * hourly (8.12.2026): Map(Tag → { Ort-ID: Fahrtbeginne je Ortsstunde }) aus cells-orte/<Tag>.json; wo Termin- und genug Vergleichstage stündlich
 * vorliegen, rechnet der Ort stundengenau (Fenster windowHours), sonst in Bändern. 7. Wert: Termine stundengenau gemessen.
 * details (Array, optional): je gemessenem Termin [Ort, Tag, Ist, Grundlinie, 'h'|'b'] – für den Abgleich der Veranstaltungsziele (Treffer).
 * @param {any[]} placed @param {Array<{ day: string, munis: Record<string, Record<string, number[]>> }>} days @param {{ holidays?: Set<string>|null, hourly?: Map<string, Record<string, number[]>>|null, details?: any[]|null }} [o]
 */
export function venueEffects(placed, days, { holidays = null, hourly = null, details = null } = {}) {
  const cls = (/** @type {string} */ d) => (weekend(d) || holidays?.has(d) ? 'we' : 'wd'), dayIx = new Map(days.map(d => [d.day, d]));
  // je Tag einmal: Zelle → Fahrtbeginne je Band (Zellen an Gemeindegrenzen summiert)
  const cellIx = new Map(), ixOf = (/** @type {any} */ d) => { let m = cellIx.get(d.day); if (m) return m; m = new Map(); for (const mu of Object.values(d.munis || {})) for (const [c, v] of Object.entries(mu || {})) { if (!Array.isArray(v)) continue; const a = m.get(c) || new Array(BANDS.length).fill(0); for (let b = 0; b < BANDS.length; b++) a[b] += v[4 + b] || 0; m.set(c, a); } cellIx.set(d.day, m); return m; };
  const byKey = new Map();
  for (const e of placed) { const b = windowBands(e), day = e.von?.slice(0, 10); if (!b?.length || !(dayIx.has(day) || (e.vid && hourly?.has(day)))) continue; let g = byKey.get(e.key); if (!g) byKey.set(e.key, g = { lat: e.lat, lon: e.lon, vid: e.vid || null, ev: new Map(), hrs: new Map(), busy: new Set() }); g.busy.add(day); if (!g.hrs.has(day)) g.hrs.set(day, windowHours(e)); if (!g.ev.has(day)) g.ev.set(day, b); }
  // jeder Termin am Ort (auch ohne Uhrzeit) sperrt seinen Tag für die Grundlinie
  for (const e of placed) { const g = byKey.get(e.key); if (g && e.von) g.busy.add(e.von.slice(0, 10)); }
  /** @type {Record<string, any[]>} */ const out = {};
  for (const [key, g] of byKey) {
    const cells = new Set(cellsNear(g.lat, g.lon)), per = new Map();
    const sum = (/** @type {any} */ d, /** @type {number[]} */ bands) => { const ix = ixOf(d); let s = 0; for (const c of cells) { const a = ix.get(c); if (a) for (const b of bands) s += a[b]; } return s; };
    const ups = [], ists = [], bases = []; let last = null, nH = 0;
    const sumH = (/** @type {string} */ d, /** @type {number[]} */ hrs) => { const a = hourly?.get(d)?.[g.vid]; let s = 0; if (a) for (const h of hrs) s += +a[h] || 0; return s; };
    for (const [day, bands] of g.ev) {
      // stundengenau, wenn der Termintag und genug Vergleichstage derselben Art in cells-orte vorliegen
      const hrs = g.hrs.get(day);
      if (g.vid && hrs?.length && hourly?.has(day)) {
        const k = `h${hrs.join(',')}|${cls(day)}`; let base = per.get(k);
        if (base === undefined) { const vals = [...hourly.keys()].filter(d => !g.busy.has(d) && cls(d) === cls(day)).map(d => sumH(d, hrs)); base = vals.length >= PLACES.minBaseDays ? median(vals) : NaN; per.set(k, base); }
        if (base >= PLACES.minBase) { const ist = sumH(day, hrs); ups.push(ist / base - 1); ists.push(ist); bases.push(base); nH++; if (!last || day > last) last = day; details?.push([key, day, ist, +base.toFixed(1), 'h']); continue; }
      }
      if (!dayIx.has(day)) continue;
      const k = bands.join(','); let base = per.get(`${k}|${cls(day)}`);
      if (base === undefined) { const vals = days.filter(d => !g.busy.has(d.day) && cls(d.day) === cls(day)).map(d => sum(d, bands)); base = vals.length >= PLACES.minBaseDays ? median(vals) : NaN; per.set(`${k}|${cls(day)}`, base); }
      if (!(base >= PLACES.minBase)) continue;
      const ist = sum(dayIx.get(day), bands); ups.push(ist / base - 1); ists.push(ist); bases.push(base); if (!last || day > last) last = day; details?.push([key, day, ist, +base.toFixed(1), 'b']);
    }
    if (ups.length) out[key] = [ups.length, +median(ups).toFixed(3), +Math.max(...ups).toFixed(3), Math.round(median(ists)), +median(bases).toFixed(1), last, nH];
  }
  return out;
}
/**
 * Abreisekurve je Ort (8.12.2026, aus cells-orte = Fahrtbeginne je Ortsstunde): je Termin mit Uhrzeit (Ende am selben Tag) zusätzliche Fahrten je Stunde
 * (Ist − Median der Tage derselben Art ohne Termin am Ort, mindestens PLACES.minBaseDays) von before Stunden vor bis after Stunden nach der Endstunde.
 * Spitze = Stunde ab Beginn mit den meisten zusätzlichen Fahrten (mindestens minPeak); spitzeMin = Mitte dieser Stunde minus Ende in Minuten (negativ =
 * vor dem Ende), dauerH = zusammenhängende Stunden um die Spitze mit mindestens holdShare × Spitze. Rückgabe { [Ort]: [Termine, spitzeMin (Median),
 * dauerH (Median), Profil = Median je Stunde ab Endstunde − before (null ohne Wert)] }.
 * @param {any[]} placed @param {Map<string, Record<string, number[]>>|null} hourly @param {{ holidays?: Set<string>|null }} [o]
 */
export const CURVE = Object.freeze({ before: 3, after: 3, minPeak: 3, holdShare: 0.5 });
/** Termine mit Uhrzeit (Ende am selben Tag) je Ort und Tag mit stündlichen Werten, dazu alle Termintage je Ort (Grundlinie ohne sie) */
function hourlyEvents(/** @type {any[]} */ placed, /** @type {Map<string, any>} */ hourly) {
  const busy = new Map(), byKey = new Map();
  for (const e of placed) { if (!e.vid || !e.von) continue; const d = e.von.slice(0, 10); let b = busy.get(e.key); if (!b) busy.set(e.key, b = new Set()); b.add(d);
    if (!e.noTime && !e.dateOnly && e.bis && e.bis.slice(0, 10) === d && hourly.has(d)) { let g = byKey.get(e.key); if (!g) byKey.set(e.key, g = new Map()); if (!g.has(d)) g.set(d, e); } }
  return { busy, byKey };
}
/** Grundlinie je Ortsstunde: Median der Tage derselben Art ohne Termin am Ort (mindestens PLACES.minBaseDays), sonst [] */
function hourBase(/** @type {Map<string, any>} */ hourly, /** @type {string} */ vid, /** @type {string} */ day, /** @type {Set<string>|undefined} */ busy, /** @type {(d: string) => string} */ cls) {
  const ds = [...hourly.keys()].filter(d => d !== day && !busy?.has(d) && cls(d) === cls(day) && hourly.get(d)?.[vid]);
  return ds.length >= PLACES.minBaseDays ? Array.from({ length: 24 }, (_, h) => median(ds.map(d => +hourly.get(d)[vid][h] || 0))) : [];
}
export function departureCurves(placed, hourly, { holidays = null } = {}) {
  const out = /** @type {Record<string, any[]>} */ ({}); if (!hourly?.size) return out;
  const cls = (/** @type {string} */ d) => (weekend(d) || holidays?.has(d) ? 'we' : 'wd'), { busy, byKey } = hourlyEvents(placed, hourly);
  const C = CURVE, W = C.before + C.after + 1;
  for (const [key, evs] of byKey) {
    const peaks = [], durs = [], prof = Array.from({ length: W }, () => /** @type {number[]} */ ([])), baseOf = new Map();
    for (const [day, e] of evs) {
      const vid = e.vid, a = hourly.get(day)?.[vid]; if (!a) continue;
      let base = baseOf.get(cls(day)); if (!base) { base = hourBase(hourly, vid, day, busy.get(key), cls); baseOf.set(cls(day), base); }
      if (!base.length) continue;
      const end = hourOfLocal(e.bis), eh = Math.floor(end), bh = Math.floor(hourOfLocal(e.von)), ex = (/** @type {number} */ h) => (h >= 0 && h <= 23 ? (+a[h] || 0) - base[h] : null);
      let ph = -1, pv = -Infinity; for (let h = Math.max(bh, eh - C.before); h <= Math.min(23, eh + C.after); h++) { const v = ex(h); if (v != null && v > pv) { pv = v; ph = h; } }
      for (let i = 0; i < W; i++) { const v = ex(eh - C.before + i); if (v != null) prof[i].push(v); }
      if (!(pv >= C.minPeak)) continue;
      let lo = ph, hi = ph; while ((ex(lo - 1) ?? -Infinity) >= C.holdShare * pv) lo--; while ((ex(hi + 1) ?? -Infinity) >= C.holdShare * pv) hi++;
      peaks.push(Math.round((ph + 0.5 - end) * 60)); durs.push(hi - lo + 1);
    }
    if (peaks.length) out[key] = [peaks.length, Math.round(median(peaks)), median(durs), prof.map(v => (v.length ? +median(v).toFixed(1) : null))];
  }
  return out;
}
export const KICK = Object.freeze({ fromH: 13, toH: 23, minPeak: 5, kickToPeakMin: 120, minCalib: 5, calibRange: [30, 300], eveningFrom: 17 * 60, minHitShare: 0.7 }); // minHitShare: Hürde der Prüfung (kickBacktest), 10.12.2026 // eveningFrom: Abendspiele ab 17 Uhr Anstoß (9.12.2026)
/**
 * Anstoß für Spiele ohne Uhrzeit schätzen (9.12.2026, dateOnly aus sport.json ohneZeit): an Tagen mit stündlichen Fahrtbeginnen (cells-orte) die
 * Stunde mit den meisten zusätzlichen Fahrtbeginnen zwischen fromH und toH Uhr (gegen die Grundlinie, mindestens minPeak) = Abreise nach dem
 * Schlusspfiff; Anstoß ≈ Mitte dieser Stunde − kickToPeakMin, auf halbe Stunden. Das Fenster des Termins wird dann wie bei Spielen mit Uhrzeit
 * (beforeMin vor bis afterMin nach dem Anstoß) gesetzt, statt 12–23 Uhr – die Wirkung wird schärfer. Rückgabe { list, n } (n = geschätzte Spiele);
 * geschätzte Termine tragen estKick (HH:MM) und bleiben dateOnly (keine Abreisekurve: die Spitze hat den Anstoß bestimmt).
 * @param {any[]} placed @param {Map<string, Record<string, number[]>>|null} hourly @param {{ holidays?: Set<string>|null, beforeMin?: number, afterMin?: number, kickToPeakMin?: number, eveningMin?: number|null, skip?: Set<string>|null }} [o]
 */
export function estimateKickoffs(placed, hourly, { holidays = null, beforeMin = 60, afterMin = 180, kickToPeakMin = KICK.kickToPeakMin, eveningMin = null, skip = null } = {}) {
  if (!hourly?.size) return { list: placed, n: 0 };
  const cls = (/** @type {string} */ d) => (weekend(d) || holidays?.has(d) ? 'we' : 'wd'), { busy } = hourlyEvents(placed, hourly), hm = (/** @type {number} */ m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  let n = 0;
  const list = placed.map(e => {
    // skip (10.12.2026): Orte, deren eigene Prüfung durchfiel
    if (!e.dateOnly || !e.vid || e.estKick || skip?.has(e.key)) return e; const day = e.von.slice(0, 10), a = hourly.get(day)?.[e.vid]; if (!a) return e;
    const base = hourBase(hourly, e.vid, day, busy.get(e.key), cls); if (!base.length) return e;
    let ph = -1, pv = -Infinity; for (let h = KICK.fromH; h <= KICK.toH; h++) { const v = (+a[h] || 0) - base[h]; if (v > pv) { pv = v; ph = h; } }
    if (!(pv >= KICK.minPeak)) return e;
    // nach Tageszeit (9.12.2026): eveningMin gilt, wenn der damit geschätzte Anstoß ab KICK.eveningFrom liegt, sonst kickToPeakMin (Nachmittag)
    const ke = eveningMin != null ? (ph + 0.5) * 60 - eveningMin : null, kick = Math.round((ke != null && ke >= KICK.eveningFrom ? ke : (ph + 0.5) * 60 - kickToPeakMin) / 30) * 30; if (kick < 9 * 60) return e;
    const from = Math.max(0, Math.floor((kick - beforeMin) / 60) * 60), to = Math.min(23 * 60 + 59, kick + afterMin), shift = (/** @type {number} */ m) => e.beginn + (m - 12 * 60) * 60e3; // beginn = 12:00 Ortszeit
    n++; return { ...e, von: `${day}T${hm(from)}`, bis: `${day}T${hm(to)}`, beginn: shift(kick), endMs: shift(to), estKick: hm(kick) };
  });
  return { list, n };
}
/**
 * Anstoß live nachkontrollieren (11.12.2026): geschätzte Anstöße (estimateKickoffs estKick) je Spiel (id) merken; steht dasselbe Spiel später mit
 * Uhrzeit in der Quelle (openfootball liefert Uhrzeiten mitunter nach; gleiche id liga:Tag:Heim), die Abweichung festhalten. prev = bisheriges
 * wirkung.anstoss.live { offen: [[id, Tag, geschätzt HH:MM, geschätzt ms]], fertig: [[id, Tag, geschätzt, echt HH:MM, Abweichung min]] }; offen
 * höchstens keepDays Tage, fertig die letzten keep. Rückgabe { offen, fertig, n, mae, share } – n, mittlere Abweichung, Anteil ≤ okMin über fertig.
 * @param {any} prev @param {any[]} placed @param {{ today: string }} o
 */
export const KICK_LIVE = Object.freeze({ keepDays: 40, keep: 60, okMin: 30 });
export function kickLive(prev, placed, { today }) {
  const C = KICK_LIVE, offen = new Map((prev?.offen || []).map((/** @type {any[]} */ r) => [r[0], r])), fertig = /** @type {any[][]} */ ((prev?.fertig || []).slice()), done = new Set(fertig.map(r => r[0]));
  const hm = (/** @type {number} */ m) => { const x = ((m % 1440) + 1440) % 1440; return `${String(Math.floor(x / 60)).padStart(2, '0')}:${String(x % 60).padStart(2, '0')}`; };
  for (const e of placed) if (e.estKick && e.id && !done.has(e.id)) offen.set(e.id, [e.id, String(e.von).slice(0, 10), e.estKick, e.beginn]);
  for (const e of placed) {
    const o = !e.dateOnly && e.id ? offen.get(e.id) : null; if (!o || !Number.isFinite(e.beginn)) continue;
    const d = Math.round((e.beginn - o[3]) / 60e3), [h, m] = String(o[2]).split(':').map(Number); fertig.push([o[0], o[1], o[2], hm(h * 60 + m + d), Math.abs(d)]); offen.delete(e.id); done.add(e.id);
  }
  const lo = new Date(Date.parse(`${today}T12:00:00Z`) - C.keepDays * 864e5).toISOString().slice(0, 10), f = fertig.slice(-C.keep);
  return { offen: [...offen.values()].filter(r => r[1] >= lo), fertig: f, n: f.length, mae: f.length ? Math.round(f.reduce((a, r) => a + r[4], 0) / f.length) : null, share: f.length ? +(f.filter(r => r[4] <= C.okMin).length / f.length).toFixed(2) : null };
}
/**
 * Eichung der Anstoß-Schätzung (9.12.2026): an Spielen mit bekanntem Anstoß und stündlichen Werten dieselbe Suche wie estimateKickoffs (stärkste
 * Stunde fromH–toH gegen die Grundlinie, mindestens minPeak) und der Abstand Anstoß → Mitte dieser Stunde in Minuten (nur calibRange, sonst war
 * die Spitze nicht die Abreise). Rückgabe [Spiele, Median, 25-%-, 75-%-Quantil] oder null – ab KICK.minCalib Spielen ersetzt der Median kickToPeakMin.
 * @param {any[]} placed @param {Map<string, Record<string, number[]>>|null} hourly @param {{ holidays?: Set<string>|null, band?: 'tag'|'abend'|null }} [o]
 */
export function kickCalib(placed, hourly, { holidays = null, band = null } = {}) {
  const offs = kickOffsets(placed, hourly, { holidays }).filter(x => !band || (band === 'abend') === (x.kick >= KICK.eveningFrom)).map(x => x.off); // band: nur Nachmittags- (tag) oder Abendspiele (abend)
  if (!offs.length) return null;
  const q = (/** @type {number} */ p) => { const b = offs.slice().sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))]; };
  return [offs.length, Math.round(median(offs)), q(0.25), q(0.75)];
}
/**
 * Prüfung der Anstoß-Schätzung (9.12.2026): jedes Spiel mit bekanntem Anstoß so behandelt, als fehle die Uhrzeit – geschätzt wie estimateKickoffs mit
 * dem Median der übrigen Spiele (gleiches Band ab KICK.minCalib − 1 Spielen, sonst alle übrigen), auf 30 min gerundet, gegen den echten Anstoß.
 * Rückgabe [Spiele, Median |Fehler| min, 90-%-Quantil |Fehler| min, Anteil höchstens 30 min daneben] oder null (unter 3 Spielen).
 * @param {any[]} placed @param {Map<string, Record<string, number[]>>|null} hourly @param {{ holidays?: Set<string>|null }} [o]
 */
export function kickBacktest(placed, hourly, { holidays = null } = {}) {
  const E = backErrors(placed, hourly, holidays); return E.length < 3 ? null : errSummary(E.map(x => x.err));
}
/**
 * Prüfung je Ort (10.12.2026): wie kickBacktest (Schätzung aus den übrigen Spielen aller Orte), die Fehler nach Ort zusammengefasst; nur Orte mit
 * mindestens 3 Spielen. Rückgabe { [Ort-Schlüssel]: [Spiele, Median |Fehler|, 90 % |Fehler|, Anteil ≤ 30 min] }.
 * @param {any[]} placed @param {Map<string, Record<string, number[]>>|null} hourly @param {{ holidays?: Set<string>|null }} [o]
 */
export function kickBacktestVenues(placed, hourly, { holidays = null } = {}) {
  const by = /** @type {Record<string, number[]>} */ ({}); for (const x of backErrors(placed, hourly, holidays)) (by[x.key] ??= []).push(x.err);
  return Object.fromEntries(Object.entries(by).filter(([, e]) => e.length >= 3).map(([k, e]) => [k, errSummary(e)]));
}
const errSummary = (/** @type {number[]} */ e0) => { const err = e0.slice().sort((a, b) => a - b); return [err.length, Math.round(median(err)), err[Math.min(err.length - 1, Math.floor(0.9 * err.length))], +(err.filter(e => e <= 30).length / err.length).toFixed(2)]; };
function backErrors(/** @type {any[]} */ placed, /** @type {Map<string, Record<string, number[]>>|null} */ hourly, /** @type {Set<string>|null} */ holidays) {
  const L = kickOffsets(placed, hourly, { holidays }); if (L.length < 3) return [];
  return L.map((x, i) => {
    const ev = (/** @type {any} */ y) => (y.kick >= KICK.eveningFrom) === (x.kick >= KICK.eveningFrom), rest = L.filter((_, j) => j !== i), same = rest.filter(ev), use = same.length >= KICK.minCalib - 1 ? same : rest;
    return { key: x.key, err: Math.abs(Math.round(((x.ph + 0.5) * 60 - median(use.map(y => y.off))) / 30) * 30 - x.kick) };
  });
}
/**
 * Hürde der Anstoß-Schätzung (10.12.2026): eigene Prüfung (kickBacktest), sonst die deutsche, wenn deren Eichung genutzt wird (band.*[1] === 'DE');
 * geschätzt wird nur ab KICK.minHitShare Spielen höchstens 30 min daneben. Ohne Prüfung: pass (ungeprüft). Rückgabe { gate: [Anteil, Quelle]|null, pass }.
 * @param {{ check: any[]|null, de?: any, band: { tag: any[], abend: any[] } }} o
 */
export function kickGate({ check, de = null, band }) {
  const gate = check ? [check[3], 'eigen'] : de?.pruefung && (band.tag[1] === 'DE' || band.abend[1] === 'DE') ? [de.pruefung[3], 'DE'] : null;
  return { gate, pass: !gate || gate[0] >= KICK.minHitShare };
}
/** Spiele mit bekanntem Anstoß und stündlichen Werten: { off (min Anstoß → Mitte der Spitzenstunde), kick (Ortsminuten), ph (Spitzenstunde) } */
function kickOffsets(/** @type {any[]} */ placed, /** @type {Map<string, Record<string, number[]>>|null} */ hourly, { holidays = /** @type {Set<string>|null} */ (null) } = {}) {
  if (!hourly?.size) return [];
  const cls = (/** @type {string} */ d) => (weekend(d) || holidays?.has(d) ? 'we' : 'wd'), { busy } = hourlyEvents(placed, hourly), seen = new Set(), offs = [];
  for (const e of placed) {
    if (e.src !== 'sport' || e.noTime || e.dateOnly || e.estKick || !e.vid || !e.von) continue;
    const day = e.von.slice(0, 10), a = hourly.get(day)?.[e.vid]; if (!a || seen.has(`${e.key}|${day}`)) continue; seen.add(`${e.key}|${day}`);
    const base = hourBase(hourly, e.vid, day, busy.get(e.key), cls); if (!base.length) continue;
    let ph = -1, pv = -Infinity; for (let h = KICK.fromH; h <= KICK.toH; h++) { const v = (+a[h] || 0) - base[h]; if (v > pv) { pv = v; ph = h; } }
    // Anstoß in Ortsminuten: Ende des Fensters (bis, Ortszeit) minus Fensterlänge ab Anstoß (endMs − beginn); von ist auf die volle Stunde gerundet
    if (!e.bis || !Number.isFinite(e.endMs) || !Number.isFinite(e.beginn)) continue;
    const kick = hourOfLocal(e.bis) * 60 + (e.bis.slice(0, 10) > day ? 1440 : 0) - (e.endMs - e.beginn) / 60e3, off = Math.round((ph + 0.5) * 60 - kick);
    if (pv >= KICK.minPeak && off >= KICK.calibRange[0] && off <= KICK.calibRange[1]) offs.push({ off, kick, ph, key: e.key });
  }
  return offs;
}
/**
 * Anreise je Ort (8.12.2026, cells-orte ankunft = Fahrtenden je Ortsstunde): zusätzliche Fahrtenden im Umkreis von beforeH Stunden vor Beginn bis
 * vor der Endstunde gegen die Grundlinie (wie departureCurves) – Fahrzeuge, die mit den Gästen ankommen und zum Ende im Umkreis stehen können.
 * Mit hourly (Fahrtbeginne, cells-orte venues) dazu der Überhang = Anreise − zusätzliche Fahrtbeginne von der Endstunde bis afterH Stunden danach
 * (> 0: Fahrzeuge bleiben nach dem Termin stehen) und das Stundenprofil ab Endstunde − profBefore bis + profAfter (zusätzliche Beginne und Enden).
 * Rückgabe { [Ort]: [Termine, Anreise (Median, ≥ 0), Überhang (Median) | null, Profil Beginne | null, Profil Enden] }.
 * @param {any[]} placed @param {Map<string, Record<string, number[]>>|null} hourlyEnd @param {{ holidays?: Set<string>|null, hourly?: Map<string, Record<string, number[]>>|null }} [o]
 */
export const ARRIVAL = Object.freeze({ beforeH: 3, afterH: 3, profBefore: 6, profAfter: 3 });
/** Überhang ab dem die Disposition nach dem Termin ans Einsammeln erinnert (Fahrzeuge) */
export const OVERHANG_MIN = 10;
export function arrivalEffects(placed, hourlyEnd, { holidays = null, hourly = null } = {}) {
  const out = /** @type {Record<string, any[]>} */ ({}); if (!hourlyEnd?.size) return out;
  const cls = (/** @type {string} */ d) => (weekend(d) || holidays?.has(d) ? 'we' : 'wd'), { busy, byKey } = hourlyEvents(placed, hourlyEnd), A = ARRIVAL, W = A.profBefore + A.profAfter + 1;
  const ex = (/** @type {number[]} */ a, /** @type {number[]} */ base, /** @type {number} */ h) => (h >= 0 && h <= 23 ? (+a[h] || 0) - base[h] : null);
  for (const [key, evs] of byKey) {
    const xs = [], ov = [], pS = Array.from({ length: W }, () => /** @type {number[]} */ ([])), pE = Array.from({ length: W }, () => /** @type {number[]} */ ([]));
    for (const [day, e] of evs) {
      const a = hourlyEnd.get(day)?.[e.vid]; if (!a) continue; const base = hourBase(hourlyEnd, e.vid, day, busy.get(key), cls); if (!base.length) continue;
      const bh = Math.floor(hourOfLocal(e.von)), eh = Math.floor(hourOfLocal(e.bis)); let x = 0;
      for (let h = Math.max(0, bh - A.beforeH); h < Math.max(eh, bh + 1) && h <= 23; h++) x += /** @type {number} */ (ex(a, base, h));
      xs.push(x); for (let i = 0; i < W; i++) { const v = ex(a, base, eh - A.profBefore + i); if (v != null) pE[i].push(v); }
      const s = hourly?.get(day)?.[e.vid]; if (!s) continue; const bs = hourBase(/** @type {Map<string, any>} */ (hourly), e.vid, day, busy.get(key), cls); if (!bs.length) continue;
      let dep = 0; for (let h = eh; h <= Math.min(23, eh + A.afterH); h++) dep += /** @type {number} */ (ex(s, bs, h));
      ov.push(x - dep); for (let i = 0; i < W; i++) { const v = ex(s, bs, eh - A.profBefore + i); if (v != null) pS[i].push(v); }
    }
    const prof = (/** @type {number[][]} */ p) => p.map(v => (v.length ? +median(v).toFixed(1) : null));
    if (xs.length) out[key] = [xs.length, Math.max(0, Math.round(median(xs))), ov.length ? Math.round(median(ov)) : null, ov.length ? prof(pS) : null, prof(pE)];
  }
  return out;
}
/**
 * Veranstaltungsziel je Anbieter (8.12.2026): Ziel = (Bedarf − Anreise) × Flottenanteil des Anbieters in der Gemeinde (latest.municipalities[ags].operators,
 * total), gegen seine Fahrzeuge im Umkreis (supplyNear ops). Nur Anbieter mit mindestens minShare der Flotte; Rückgabe [[Anbieter, im Umkreis, Ziel]]
 * nach Lücke (Ziel − im Umkreis) absteigend.
 * @param {{ need: number, inflow?: number, ops?: Record<string, number> }} e @param {Record<string, { total?: number }>|null|undefined} fleet
 */
export const OP_TARGET = Object.freeze({ minShare: 0.05, max: 4 });
export function opTargets(e, fleet) {
  const tot = Object.values(fleet || {}).reduce((a, o) => a + (o?.total || 0), 0), net = Math.max(0, (e.need || 0) - (e.inflow || 0)); if (!(tot > 0) || !net) return [];
  return Object.entries(fleet || {}).filter(([, o]) => (o?.total || 0) / tot >= OP_TARGET.minShare)
    .map(([op, o]) => [op, e.ops?.[op] || 0, Math.round(net * (o.total || 0) / tot)]).filter(r => /** @type {number} */ (r[2]) > 0)
    .sort((a, b) => /** @type {number} */ (b[2]) - /** @type {number} */ (b[1]) - (/** @type {number} */ (a[2]) - /** @type {number} */ (a[1]))).slice(0, OP_TARGET.max);
}
/**
 * Orte nach Nutzen (8.12.2026): zusätzliche Fahrten je Termin (Median Ist − Grundlinie aus der Wirkung) × kommende Termine (placeEvents der nächsten
 * Tage) – wo sich Fahrzeuge zu Veranstaltungen am meisten lohnen. Rückgabe { [Ort]: [Termine kommend, zusätzliche Fahrten je Termin, zusammen] },
 * nur Orte mit gemessener Wirkung und mehr Fahrten als ohne Termin.
 * @param {Record<string, number[]>} orte wirkung.orte @param {any[]} upcoming placeEvents der kommenden Tage
 */
export const VALUE_DAYS = 30;
export function venueValue(orte, upcoming) {
  const n = new Map(), seen = new Set(); for (const e of upcoming || []) { const k = `${e.key}|${e.beginn}`; if (seen.has(k)) continue; seen.add(k); n.set(e.key, (n.get(e.key) || 0) + 1); }
  const out = /** @type {Record<string, number[]>} */ ({});
  for (const [key, c] of n) { const w = orte?.[key]; if (!w) continue; const x = Math.round(w[3] - w[4]); if (x > 0) out[key] = [c, x, c * x]; }
  return out;
}
/** Wirkung (Anteil, 0,25 = +25 %) als Text: ab dreifach „×N“, sonst Prozent; nf = Zahlformat der Seite */
export const effectText = (/** @type {number} */ x, nf = (/** @type {number} */ n) => String(n)) => (x + 1 >= 3 ? `×${nf(Math.round(x + 1))}` : `${x >= 0 ? '+' : '−'}${nf(Math.round(Math.abs(x) * 100))} %`);
/**
 * Merkmal je Termin aus der gemessenen Wirkung am Ort (8.12.2026, Sammler 17-sport-termine): 'none' = mindestens dropN Termine mit Median ≤ +15 % –
 * fällt aus der Prognose (rauscht nur im Merkmal event); 'big' = mindestens bigN Termine mit Median ≥ ×3 – zählt wie ein Heimspiel (Merkmal sport,
 * Art veranstaltung-gross); sonst 'event' (auch ohne Messung). w = veranstaltungen.json wirkung.orte[Ort].
 * @param {any[]|null|undefined} w
 */
export function effectClass(w) {
  if (!Array.isArray(w)) return 'event';
  const [n, med] = w, C = EFFECT_CLASS;
  if (n >= C.dropN && med <= C.dropMax) return 'none';
  if (n >= C.bigN && med >= C.bigMin) return 'big';
  return 'event';
}
/**
 * Veranstaltungsziele (8.12.2026): Protokoll der Schätzungen vor dem Termin (Phase alarme) und Abgleich danach (Phase sport-termine).
 * recordTarget: Eintrag je Termin und Ort anlegen oder vor Beginn den letzten Bestand nachtragen; matchTargets: gemessene Ist/Grundlinie aus
 * venueEffects details eintragen (extra = Ist − Grundlinie), limited = das Angebot hat die Fahrten begrenzt (weniger Fahrzeuge vor Ort als Bedarf
 * und mindestens 80 % von ihnen zusätzlich genutzt). Rückgabe jeweils die neue Liste (höchstens TARGETS.keepDays Tage).
 */
export const TARGETS = Object.freeze({ keepDays: 60, limitedShare: 0.8 });
/** @param {any[]} list @param {any} e (event-supply-Eintrag) @param {{ now: number, day: string, pk: string, alarmed?: Set<string>|null }} o */
export function recordTarget(list, e, { now, day, pk, alarmed = null }) {
  const out = [...(list || [])], x = out.find(t => t.key === e.key);
  // opsLast (9.12.2026): Lücke je Anbieter [Anbieter, Fahrzeuge im Umkreis, Ziel] beim letzten Stand vor Beginn – für „dauerhaft zu knapp“ (targetStreaks)
  if (!x) out.push({ key: e.key, pk, day, ags: e.ags, place: e.place, title: e.title, beginn: e.beginn, need: e.need, ...(e.needBase != null && e.needBase !== e.need ? { needBase: e.needBase } : {}), avail: e.avail, at: now, availLast: e.avail, atLast: now, ...(e.opTargets?.length ? { opsLast: e.opTargets } : {}), ...(e.ov ? { ov: e.ov, lat: e.lat, lon: e.lon, endMs: e.endMs, opsAvailLast: e.ops || {}, ...(e.ovF != null ? { ovF: e.ovF } : {}), ...(e.ovSkip ? { ovSkip: true } : {}) } : {}), measured: null });
  else if (now < e.beginn) { x.availLast = e.avail; x.atLast = now; if (e.opTargets?.length) x.opsLast = e.opTargets; if (x.ov) x.opsAvailLast = e.ops || {}; }
  if (alarmed?.has(e.key)) (x || out[out.length - 1]).alarmAt ??= now; // Alarm „wenig Fahrzeuge“ gegeben → Ergebnis wird nach dem Termin gemeldet
  return out.filter(t => now - (t.beginn || 0) < TARGETS.keepDays * 86400e3);
}
/** @param {any[]} list @param {any[]} details [Ort, Tag, Ist, Grundlinie, Art] @param {string} today */
export function matchTargets(list, details, today) {
  const by = new Map((details || []).map(d => [`${d[0]}|${d[1]}`, d]));
  return (list || []).map(t => {
    if (t.measured || !(t.day < today)) return t;
    const d = by.get(`${t.pk}|${t.day}`); if (!d) return t;
    const extra = Math.round(d[2] - d[3]), lim = t.availLast < t.need && extra >= TARGETS.limitedShare * t.availLast;
    return { ...t, measured: { ist: d[2], base: d[3], extra, how: d[4], limited: lim } };
  });
}
/**
 * Einschätzung eines gemessenen Ziels (8.12.2026, Prognose-Tabelle, Ergebnis-Meldung, Wochenbericht): 'limited' = das Angebot war die Grenze,
 * 'hit' = zusätzliche Fahrten innerhalb ±30 % des Bedarfs, sonst 'less' bzw. 'more'; null ohne Messung.
 * @param {any} z auflagen/veranstaltungsziele.json-Eintrag
 */
export const targetVerdict = (z) => (!z?.measured ? null : z.measured.limited ? 'limited' : z.measured.extra >= 0.7 * z.need && z.measured.extra <= 1.3 * z.need ? 'hit' : z.measured.extra < z.need ? 'less' : 'more');
/**
 * Ergebnis nach dem Termin (8.12.2026): für Ziele mit Alarm „wenig Fahrzeuge“ (alarmAt) und Messung, die noch nicht gemeldet sind, je ein Eintrag fürs
 * Alarm-Protokoll und den Feed der Gemeinde (Art event, level info, follow = Nachtrag; zählt im Wochenbericht nicht als Alarm). Markiert reportedAt.
 * Rückgabe { items (neue Liste), results }.
 * @param {any[]|null|undefined} list @param {{ now: number, fmt?: (n: number) => string }} o
 */
export function targetResults(list, { now, fmt = (n) => new Intl.NumberFormat('de-DE').format(n) }) {
  const results = /** @type {any[]} */ ([]);
  const items = (list || []).map(z => {
    if (!z.alarmAt || !z.measured || z.reportedAt) return z;
    const v = targetVerdict(z), m = z.measured;
    const say = { limited: 'Das Angebot war die Grenze: mit mehr Fahrzeugen wären vermutlich mehr Fahrten entstanden.', hit: 'Die Schätzung lag richtig (±30 %).', less: 'Weniger als geschätzt – die Warnung war hier zu vorsichtig.', more: 'Mehr als geschätzt.' }[/** @type {string} */ (v)];
    // an die Anbieter, die vor Beginn eine Lücke hatten (9.12.2026, opsLast): der Nachtrag erscheint auch in deren Feeds
    const gap = (z.opsLast || []).filter((/** @type {any[]} */ r) => r[2] > r[1]);
    results.push({ id: `event-result:${z.ags}:${encodeURIComponent(z.pk)}:${z.beginn}`, at: now, ags: z.ags, kind: 'event', op: z.place, follow: true, level: 'info', title: `${z.place}: Ergebnis nach ${z.title}`,
      text: `Im Umkreis von 500 m begannen ${fmt(Math.max(0, m.extra))} Fahrten mehr als an Tagen ohne Termin (${fmt(m.ist)} statt ${fmt(Math.round(m.base))}); geschätzt waren rund ${fmt(z.need)}, vor Beginn standen ${fmt(z.availLast)} verfügbare Fahrzeuge dort.${gap.length ? ` Lücke je Anbieter vor Beginn: ${gap.map((/** @type {any[]} */ r) => `${r[0]} ${fmt(r[1])} von ${fmt(r[2])}`).join(', ')}.` : ''} ${say}`,
      ...(gap.length ? { ops: gap.map((/** @type {any[]} */ r) => r[0]) } : {}) });
    return { ...z, reportedAt: now };
  });
  return { items, results };
}
/**
 * Dauerhaft zu knapp (9.12.2026): war das Angebot an einem Ort bei den letzten STREAK.n gemessenen Terminen jedes Mal die Grenze und hat keiner davon
 * schon gemeldet (streakAt), ein Alarm event mit den Anbietern mit der größten Lücke (opsLast des letzten Termins, höchstens STREAK.maxOps) in ops –
 * er erscheint in deren Feeds. Danach erst wieder nach STREAK.n weiteren begrenzten Terminen. Rückgabe { items (letzter mit streakAt), results }.
 * @param {any[]|null|undefined} list @param {{ now: number, fmt?: (n: number) => string }} o
 */
export const STREAK = Object.freeze({ n: 3, maxOps: 3 });
export function targetStreaks(list, { now, fmt = (n) => new Intl.NumberFormat('de-DE').format(n) }) {
  const items = [...(list || [])], results = /** @type {any[]} */ ([]), by = /** @type {Map<string, number[]>} */ (new Map());
  items.forEach((z, i) => { if (z?.measured && z.pk) { const a = by.get(z.pk) || []; a.push(i); by.set(z.pk, a); } });
  for (const idx of by.values()) {
    const last = idx.sort((a, b) => items[a].beginn - items[b].beginn).slice(-STREAK.n).map(i => items[i]);
    if (last.length < STREAK.n || !last.every(z => z.measured.limited) || last.some(z => z.streakAt)) continue;
    const z = last[last.length - 1], gap = (z.opsLast || []).filter((/** @type {any[]} */ r) => r[2] > r[1]).sort((/** @type {any[]} */ a, /** @type {any[]} */ b) => (b[2] - b[1]) - (a[2] - a[1])).slice(0, STREAK.maxOps);
    const ex = Math.round(median(last.map(x => Math.max(0, x.measured.extra)))), av = Math.round(median(last.map(x => x.availLast ?? x.avail ?? 0))), nd = Math.round(median(last.map(x => x.need)));
    results.push({ id: `event-streak:${z.ags}:${encodeURIComponent(z.pk)}:${z.beginn}`, at: now, ags: z.ags, kind: 'event', op: z.place, title: `${z.place}: ${STREAK.n}-mal in Folge zu wenig Fahrzeuge`,
      text: `Bei den letzten ${STREAK.n} Terminen (${last.map(x => x.title).join(', ')}) war das Angebot die Grenze: im Mittel ${fmt(ex)} Fahrten mehr als an Tagen ohne Termin bei ${fmt(av)} verfügbaren Fahrzeugen im Umkreis von 500 m, gebraucht wurden rund ${fmt(nd)}.${gap.length ? ` Größte Lücke zuletzt: ${gap.map((/** @type {any[]} */ r) => `${r[0]} ${fmt(r[1])} von ${fmt(r[2])}`).join(', ')}.` : ''} Zum nächsten Termin früher und mehr Fahrzeuge hinstellen.`,
      ...(gap.length ? { ops: gap.map((/** @type {any[]} */ r) => r[0]) } : {}) });
    const k = items.indexOf(z); items[k] = { ...z, streakAt: now };
  }
  return { items, results };
}
/**
 * Überhang nachmessen (10.12.2026): für Ziele mit vorgemerktem Überhang (ov, wirkung.anreise; die Disposition merkt die Abholung vor) im ersten Lauf
 * fromMin–toMin Minuten nach dem Ende die verfügbaren Fahrzeuge im Umkreis (supplyNear) gegen den letzten Stand vor Beginn: extra = jetzt − vorher.
 * Urteil 'yes' (≥ 70 % von ov), 'part' (≥ 30 %), sonst 'no'; markiert after = { at, avail, extra, v } und meldet je Termin einen Nachtrag (Art event,
 * follow, info) an die Gemeinde und die Anbieter mit dem größten Zuwachs (ops, höchstens 3). Schon eingesammelte Fahrzeuge fehlen in der Zählung.
 * Rückgabe { items (neue Liste), results }.
 * @param {any[]|null|undefined} list @param {{ now: number, vehicles?: any[], stations?: any[]|null, fmt?: (n: number) => string }} o
 */
export const AFTER_CHECK = Object.freeze({ fromMin: 120, toMin: 360, yes: 0.7, part: 0.3, maxOps: 3 });
export function overhangChecks(list, { now, vehicles = [], stations = null, fmt = (n) => new Intl.NumberFormat('de-DE').format(n) }) {
  const C = AFTER_CHECK, results = /** @type {any[]} */ ([]);
  const items = (list || []).map(z => {
    if (!(z?.ov > 0) || z.after || !(z.endMs > 0) || z.lat == null || now < z.endMs + C.fromMin * 60e3 || now > z.endMs + C.toMin * 60e3) return z;
    // gelernt (11.12.2026, overhangFactors): vorgemerkt war ov × ovF; ovSkip oder 0 = nicht vorgemerkt → still messen (Urteil gegen ov), ohne Nachtrag
    const noted = z.ovSkip ? 0 : Math.round(z.ov * (z.ovF ?? 1)), ref = noted || z.ov;
    const s = supplyNear(z, vehicles, { stations }), before = z.availLast ?? z.avail ?? 0, extra = s.n - before, v = extra >= C.yes * ref ? 'yes' : extra >= C.part * ref ? 'part' : 'no';
    // Zuwachs je Anbieter (11.12.2026, after.ops, overhangOpShares): alle Anbieter vor Beginn oder jetzt, negativ als 0
    const opsR = Object.fromEntries([...new Set([...Object.keys(s.ops), ...Object.keys(z.opsAvailLast || {})])].map(op => [op, Math.max(0, (s.ops[op] || 0) - (z.opsAvailLast?.[op] || 0))]));
    const rise = Object.entries(opsR).filter(r => r[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, C.maxOps);
    if (!noted) return { ...z, after: { at: now, avail: s.n, extra, v, noted: 0, ops: opsR } };
    const say = { yes: 'Der Überhang stand wirklich da – die Abholung lohnt sich hier.', part: 'Ein Teil davon stand da.', no: 'Kaum Überhang – die vorgemerkte Abholung war hier wohl unnötig.' }[v];
    const h = Math.round((now - z.endMs) / 360e4 * 10) / 10;
    results.push({ id: `event-after:${z.ags}:${encodeURIComponent(z.pk)}:${z.beginn}`, at: now, ags: z.ags, kind: 'event', op: z.place, follow: true, level: 'info', title: `${z.place}: Überhang nach ${z.title} nachgemessen`,
      text: `Vorgemerkt waren rund ${fmt(noted)} Fahrzeuge zum Einsammeln${z.ovF != null && z.ovF !== 1 ? ` (gelernt: ${fmt(Math.round(z.ovF * 100))} % des üblichen Überhangs von ${fmt(z.ov)})` : ''}. ${fmt(h)} h nach dem Ende standen im Umkreis von 500 m ${fmt(s.n)} verfügbare Fahrzeuge, vor Beginn ${fmt(before)} (${extra >= 0 ? '+' : '−'}${fmt(Math.abs(extra))}${rise.length ? `; Zuwachs ${rise.map(r => `${r[0]} +${fmt(/** @type {number} */ (r[1]))}`).join(', ')}` : ''}). ${say} Schon eingesammelte Fahrzeuge zählen nicht mit.`,
      ...(rise.length ? { ops: rise.map(r => r[0]) } : {}) });
    return { ...z, after: { at: now, avail: s.n, extra, v, noted, ops: opsR } };
  });
  return { items, results };
}
/**
 * Überhang lernen (11.12.2026): je Ort aus den letzten lastN Nachmessungen (after) der Median von extra / ov (gekappt 0 bis maxF) als Faktor f auf
 * den Überhang, den die Disposition vormerkt – ab minN Nachmessungen; skip, wenn die letzten skipN alle „unnötig“ waren (dann merkt die Disposition
 * dort nichts mehr vor, gemessen wird still weiter, ein Treffer hebt skip wieder auf). Rückgabe { Ort: { f, n, skip? } }.
 * @param {any[]|null|undefined} list
 */
export const AFTER_LEARN = Object.freeze({ minN: 2, lastN: 5, skipN: 3, maxF: 1.5, minRise: 10 });
export function overhangFactors(list) {
  const C = AFTER_LEARN, by = /** @type {Map<string, any[]>} */ (new Map()), out = /** @type {Record<string, { f: number, n: number, skip?: boolean }>} */ ({});
  for (const z of list || []) if (z?.after && z.ov > 0 && z.pk) { const a = by.get(z.pk) || []; a.push(z); by.set(z.pk, a); }
  for (const [pk, a] of by) {
    const last = a.sort((x, y) => x.beginn - y.beginn).slice(-C.lastN), skip = last.length >= C.skipN && last.slice(-C.skipN).every(z => z.after.v === 'no');
    if (last.length < C.minN) continue;
    out[pk] = { f: +Math.min(C.maxF, Math.max(0, median(last.map(z => z.after.extra / z.ov)))).toFixed(2), n: last.length, ...(skip ? { skip: true } : {}) };
  }
  return out;
}
/**
 * Überhang je Anbieter (11.12.2026): Anteil jedes Anbieters am Zuwachs (after.ops) der letzten lastN Nachmessungen je Ort mit zusammen mindestens
 * minRise Fahrzeugen Zuwachs, ab minN solchen – statt nach Flottengröße aufzuteilen. Anbieter, die da waren, aber nichts dazubekamen, stehen mit 0.
 * Rückgabe { Ort: { Anbieter: Anteil } }.
 * @param {any[]|null|undefined} list
 */
export function overhangOpShares(list) {
  const C = AFTER_LEARN, by = /** @type {Map<string, any[]>} */ (new Map()), out = /** @type {Record<string, Record<string, number>>} */ ({});
  for (const z of list || []) { const r = z?.after?.ops; if (!r || !z.pk) continue; const tot = Object.values(r).reduce((/** @type {number} */ a, /** @type {any} */ x) => a + (+x || 0), 0); if (tot < C.minRise) continue; const a = by.get(z.pk) || []; a.push(z); by.set(z.pk, a); }
  for (const [pk, a] of by) {
    const last = a.sort((x, y) => x.beginn - y.beginn).slice(-C.lastN); if (last.length < C.minN) continue;
    const sum = /** @type {Record<string, number>} */ ({}); for (const z of last) for (const [op, x] of Object.entries(z.after.ops)) sum[op] = (sum[op] || 0) + (+x || 0);
    const tot = Object.values(sum).reduce((x, y) => x + y, 0); if (tot > 0) out[pk] = Object.fromEntries(Object.entries(sum).map(([op, x]) => [op, +(x / tot).toFixed(2)]));
  }
  return out;
}
const clockDe = (/** @type {number} */ ms) => new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }).format(ms);
/**
 * Überhang-Vorschau (11.12.2026, Runde M): für Ziele mit vorgemerktem Überhang (ov × ovF, nicht skip), einmal je Termin vor dem Ende, ein Eintrag
 * an die Gemeinde und die Anbieter mit der erwarteten Zahl je Anbieter – Anteil gelernt aus dem Zuwachs (overhangOpShares), sonst nach den
 * Fahrzeugen am Ort vor Beginn (opsAvailLast). Art event, follow, info; markiert previewed. Rückgabe { items, results }.
 * @param {any[]|null|undefined} list @param {{ now: number, fromH?: number, maxOps?: number, fmt?: (n: number) => string }} o
 */
export function overhangPreviews(list, { now, fromH = 2, maxOps = 3, fmt = (n) => new Intl.NumberFormat('de-DE').format(n) }) {
  const learned = overhangOpShares(list), results = /** @type {any[]} */ ([]);
  const items = (list || []).map(z => {
    if (!(z?.ov > 0) || z.ovSkip || z.previewed || !(z.endMs > now)) return z;
    const noted = Math.round(z.ov * (z.ovF ?? 1)); if (!(noted > 0)) return z;
    const L = learned[z.pk], near = z.opsAvailLast || {}, tot = Object.values(near).reduce((/** @type {number} */ a, /** @type {any} */ x) => a + (+x || 0), 0);
    const share = L || (tot > 0 ? Object.fromEntries(Object.entries(near).map(([op, x]) => [op, (+x || 0) / tot])) : {});
    const per = Object.entries(share).map(([op, x]) => [op, Math.round(noted * x)]).filter(r => /** @type {number} */ (r[1]) > 0).sort((a, b) => /** @type {number} */ (b[1]) - /** @type {number} */ (a[1])).slice(0, maxOps);
    results.push({ id: `event-ov:${z.ags}:${encodeURIComponent(z.pk)}:${z.beginn}`, at: now, ags: z.ags, kind: 'event', op: z.place, follow: true, level: 'info', title: `${z.place}: Überhang nach ${z.title} erwartet`,
      text: `Nach dem Ende (gegen ${clockDe(z.endMs)}) bleiben dort meist rund ${fmt(noted)} Fahrzeuge mehr stehen als abfahren${z.ovF != null && z.ovF !== 1 ? ' (aus den Nachmessungen gelernt)' : ''}.${per.length ? ` Erwartet je Anbieter: ${per.map(r => `${r[0]} rund ${fmt(/** @type {number} */ (r[1]))}`).join(', ')} (${L ? 'nach dem Zuwachs bei früheren Terminen' : 'nach den Fahrzeugen am Ort vor Beginn'}).` : ''} Die Disposition merkt die Abholung ab ${clockDe(z.endMs + fromH * 3600e3)} vor.`,
      ...(per.length ? { ops: per.map(r => r[0]) } : {}) });
    return { ...z, previewed: now };
  });
  return { items, results };
}
/** vorgemerkter Überhang (11.12.2026): roher Überhang ov (wirkung.anreise) ab OVERHANG_MIN × gelernter Faktor; null ohne Vormerkung (zu klein, skip, Faktor 0) */
export const overhangNoted = (/** @type {number|null|undefined} */ ov, /** @type {{ f: number, skip?: boolean }|undefined} */ L) => (!(ov != null && ov >= OVERHANG_MIN) || L?.skip ? null : Math.round(ov * (L?.f ?? 1)) || null);
/** Überhang einer Gemeinde in einem Zeitraum (11.12.2026, Wochenbericht): { n, yes, part, no } der vorgemerkten und nachgemessenen Termine von von bis bis (Tage). */
export function overhangSummary(/** @type {any[]|null|undefined} */ list, /** @type {string} */ ags, /** @type {string} */ von, /** @type {string} */ bis) {
  const o = { n: 0, yes: 0, part: 0, no: 0 };
  for (const z of list || []) { if (z.ags !== ags || !(z.day >= von && z.day <= bis) || !(z.after?.noted > 0)) continue; o.n++; o[/** @type {'yes'|'part'|'no'} */ (z.after.v)]++; }
  return o;
}
/** Bilanz der Ziele einer Gemeinde in einem Zeitraum (Wochenbericht): { n, hit, limited, less, more } der gemessenen Termine von von bis bis (Tage). */
export function targetSummary(/** @type {any[]|null|undefined} */ list, /** @type {string} */ ags, /** @type {string} */ von, /** @type {string} */ bis) {
  const o = { n: 0, hit: 0, limited: 0, less: 0, more: 0 };
  for (const z of list || []) { if (z.ags !== ags || !(z.day >= von && z.day <= bis)) continue; const v = targetVerdict(z); if (!v) continue; o.n++; o[v]++; }
  return o;
}
/**
 * Ziele aus den Treffern lernen (8.12.2026): je Ort aus den gemessenen Veranstaltungszielen ein Faktor auf den Bedarf – Median von
 * zusätzliche Fahrten / Bedarf (ohne frühere Anpassung, needBase) ab minN gemessenen Terminen, begrenzt auf minF…maxF; hat das Angebot die Fahrten
 * mindestens limitedMin-mal begrenzt (die Messung zeigt dann nur, was die Fahrzeuge hergaben), mindestens limitedF und Alarm earlierH Stunden früher.
 * Rückgabe { [Ort]: { n, lim, f, earlierH } } nur für Orte mit mindestens minN gemessenen Terminen.
 */
export const LEARN = Object.freeze({ minN: 2, minF: 0.6, maxF: 1.5, limitedMin: 2, limitedF: 1.3, earlierH: 1.5 });
/** @param {any[]|null|undefined} items auflagen/veranstaltungsziele.json items */
export function targetFactors(items) {
  const by = /** @type {Record<string, { r: number[], lim: number }>} */ ({});
  for (const t of items || []) { const nb = t.needBase ?? t.need; if (!t.measured || !(nb > 0) || !t.pk) continue; const o = (by[t.pk] ??= { r: [], lim: 0 }); o.r.push(t.measured.extra / nb); if (t.measured.limited) o.lim++; }
  const out = /** @type {Record<string, { n: number, lim: number, f: number, earlierH: number }>} */ ({});
  for (const [pk, o] of Object.entries(by)) {
    if (o.r.length < LEARN.minN) continue; const b = o.r.sort((x, y) => x - y), n = b.length, med = (b[(n - 1) >> 1] + b[n >> 1]) / 2, lim = o.lim >= LEARN.limitedMin;
    const f = Math.min(LEARN.maxF, Math.max(lim ? LEARN.limitedF : LEARN.minF, med));
    out[pk] = { n, lim: o.lim, f: +f.toFixed(2), earlierH: lim ? LEARN.earlierH : 0 };
  }
  return out;
}
/**
 * Lernverlauf je Ort (9.12.2026): je Ort und ISO-Kalenderwoche (Tag des Termins) gemessene Termine, davon getroffen (±30 %) und vom Angebot begrenzt,
 * und der Faktor nach dieser Woche (targetFactors über alle Termine bis zum Sonntag; null = noch unter LEARN.minN). Letzte `weeks` Wochen mit Messung.
 * Rückgabe { weeks: ['2026-W49', …], rows: [{ pk, place, ags, n, cells: { [Woche]: { n, hit, lim, f } } }] } (Orte nach Terminen).
 * @param {any[]|null|undefined} items auflagen/veranstaltungsziele.json items
 */
export function targetHistory(items, { weeks = 6 } = {}) {
  const wk = (/** @type {string} */ day) => { const d = new Date(`${day}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)); const y = d.getUTCFullYear();
    return { key: `${y}-W${String(1 + Math.floor((d.getTime() - Date.UTC(y, 0, 1, 12)) / 604800e3)).padStart(2, '0')}`, sun: new Date(d.getTime() + 3 * 864e5).toISOString().slice(0, 10) }; };
  const M = (items || []).filter(z => z?.measured && z.pk).map(z => ({ z, day: z.day || new Date(z.beginn).toISOString().slice(0, 10) }));
  const W = /** @type {Map<string, string>} */ (new Map()); for (const x of M) { const w = wk(x.day); W.set(w.key, w.sun); }
  const keys = [...W.keys()].sort().slice(-weeks), rows = /** @type {Record<string, any>} */ ({});
  for (const k of keys) {
    const sun = /** @type {string} */ (W.get(k)), F = targetFactors(M.filter(x => x.day <= sun).map(x => x.z));
    for (const { z, day } of M) { if (wk(day).key !== k) continue; const r = (rows[z.pk] ??= { pk: z.pk, place: z.place, ags: z.ags || null, n: 0, cells: {} }), c = (r.cells[k] ??= { n: 0, hit: 0, lim: 0, f: null });
      c.n++; r.n++; const v = targetVerdict(z); if (v === 'hit') c.hit++; if (v === 'limited') c.lim++; }
    for (const r of Object.values(rows)) if (r.cells[k]) r.cells[k].f = F[r.pk]?.f ?? null;
  }
  return { weeks: keys, rows: Object.values(rows).sort((a, b) => b.n - a.n || String(a.place).localeCompare(String(b.place))) };
}
export const EFFECT_CLASS = Object.freeze({ dropN: 3, dropMax: 0.15, bigN: 2, bigMin: 2 });
export const EFFECT_FIELDS = Object.freeze(['termine', 'median', 'max', 'ist', 'grundlinie', 'zuletzt', 'stundengenau']);

/**
 * Hinweis zur Disposition je Ort für die Karte: verfügbare Fahrzeuge ≤ radiusM um den Ort (je Anbieter) gegen den Schnitt der Gemeinde
 * (verfügbare Fahrzeuge / Fläche × Kreisfläche). vehicles = [{ lat, lon, operator, disabled, reserved }].
 * stations (Sammler, 8.12.2026): Stationen mit buchbaren Rädern (bookable) zählen mit, wenn ihre Quelle keine Fahrzeugliste hat (sonst doppelt).
 * @param {{ lat: number, lon: number }} p @param {any[]} vehicles @param {{ areaKm2?: number|null, inScope?: number, stations?: any[]|null }} [o]
 */
export function supplyNear(p, vehicles, { areaKm2 = null, inScope = 0, stations = null } = {}) {
  const r = PLACES.radiusM, dLat = r / 111320, dLon = r / (111320 * Math.cos((p.lat * Math.PI) / 180)), ops = /** @type {Record<string, number>} */ ({});
  let n = 0;
  for (const v of vehicles || []) {
    if (v.disabled || v.reserved || Math.abs(v.lat - p.lat) > dLat || Math.abs(v.lon - p.lon) > dLon || distM(p.lat, p.lon, v.lat, v.lon) > r) continue;
    n++; ops[v.operator] = (ops[v.operator] || 0) + 1;
  }
  for (const st of stations || []) {
    const b = +st.bookable || 0; if (!b || st.hasVehicleList || Math.abs(st.lat - p.lat) > dLat || Math.abs(st.lon - p.lon) > dLon || distM(p.lat, p.lon, st.lat, st.lon) > r) continue;
    n += b; ops[st.operator] = (ops[st.operator] || 0) + b;
  }
  const ref = areaKm2 > 0 && inScope > 0 ? (inScope / areaKm2) * Math.PI * (r / 1000) ** 2 : null;
  return { n, ops, ref: ref == null ? null : +ref.toFixed(1), low: ref != null && ref >= 2 && n < ref / 2 };
}
