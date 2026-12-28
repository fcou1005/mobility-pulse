// @ts-check
// Mobility Pulse — Ladestationen planen (28.12.2026, LD-2): Niveau je Schnelllade-Standort, Autobahn-Strecken mit Lücken und Belegung, Ausbau-Bedarf je
// Gemeinde und Ladestopps für eine Fahrt. Bestand aus dem Ladesäulenregister (Bundesnetzagentur) bzw. der französischen IRVE-Basis, Belegung aus der Echtzeit.
// Reine Funktionen ohne Abruf; Sammler scripts/energie/, Ansicht web/laden-plan.js, Handbuch handbuch/laden.md.
import { LADEN, hourOfWeek } from './pulse-laden.js';
import { SITE, nationalAt } from './pulse-laden-orte.js';

export const PLAN = Object.freeze({
  /** Messungen (Ladepunkt-Stunden), ab denen das eigene Niveau eines Standorts zur Hälfte zählt */ kSite: 60,
  /** alte Messungen verblassen: Obergrenze der Ladepunkt-Stunden */ maxObs: 2000,
  /** Standorte höchstens so weit neben der Strecke (km Luftlinie) */ corridorKm: 2.5,
  /** Belegung in der Spitzenstunde, ab der eine Klasse als knapp gilt (Annahme) */ target: Object.freeze({ ac: 0.5, dc: 0.4, hpc: 0.4 }),
  /** Einwohner-Klassen für den Vergleich der Versorgung */ size: Object.freeze([5e3, 2e4, 5e4, 1e5, 5e5]),
  /** Abschnitte der Strecken (km) */ section: 50,
});
const CLS = LADEN.classes, r1 = (/** @type {number} */ x) => Math.round(x * 10) / 10, r3 = (/** @type {number} */ x) => Math.round(x * 1000) / 1000;
export const kmBetween = (/** @type {number} */ la1, /** @type {number} */ lo1, /** @type {number} */ la2, /** @type {number} */ lo2) => Math.hypot((la1 - la2) * 111.2, (lo1 - lo2) * 111.2 * Math.cos((la1 + la2) * Math.PI / 360));

/** Anteil der Zeit, in der alle n Ladepunkte belegt sind, bei Belegung r: r^(n^0,55), angepasst an 5.900 HPC-Standorte vom 28.12.2026 (1 Punkt 21 %, 2: 12 %, 4: 6 %, 8: 4 %) @param {number} r @param {number} n */
export const fullChance = (r, n) => (n > 0 ? Math.min(1, Math.max(0, r)) ** (n ** 0.55) : 1);

/**
 * Niveau je Schnelllade-Standort fortschreiben: L[Kennung] = [Σ(belegt − gemeldet × Landesquote), Σ gemeldet, Stunden 7–21 Uhr, davon ganz voll].
 * Höchstens einmal je Stunde. Standorte, die es nicht mehr gibt, fallen heraus.
 * @param {any} prev { h, L } @param {Record<string, { o: any[][], ids?: string[] }>} byLand @param {any} profile @param {number} at @param {string} tz
 */
export function siteLevels(prev, byLand, profile, at, tz) {
  const h = Math.floor(at / 3600e3); if (prev?.h === h) return prev;
  const L = /** @type {Record<string, number[]>} */ ({}), nat = { hpc: nationalAt(profile, 'hpc', at, tz), dc: nationalAt(profile, 'dc', at, tz) }, day = ((x) => x >= 7 && x < 21)(hourOfWeek(at, tz) % 24);
  for (const x of Object.values(byLand)) x.o.forEach((r, i) => {
    const id = x.ids?.[i], n = r[SITE.hpc] + r[SITE.dc]; if (!id || !n) return;
    const old = prev?.L?.[id] || [0, 0, 0, 0], other = r[SITE.ac], lost = r[SITE.broken] + r[SITE.unknown], known = Math.max(0, n - (other ? Math.min(lost, n) : lost));
    if (!known) { if (prev?.L?.[id]) L[id] = old; return; }
    const busy = Math.min(known, r[SITE.hpcBusy] + r[SITE.dcBusy]), exp = (r[SITE.hpc] * (nat.hpc ?? 0) + r[SITE.dc] * (nat.dc ?? nat.hpc ?? 0)) / n, f = old[1] > PLAN.maxObs ? 0.9 : 1;
    L[id] = [r3(old[0] * f + busy - known * exp), r3(old[1] * f + known), old[2] + (day ? 1 : 0), old[3] + (day && busy >= known ? 1 : 0)];
  });
  return { h, L };
}
/** Niveau über dem Landesmittel, geschrumpft @param {number[]|undefined} l */
export const levelOf = (l) => (l ? r3(l[0] / (l[1] + PLAN.kSite)) : 0);

/** Spalten in laden/schnell.json */
export const FAST = Object.freeze({ lat: 0, lon: 1, name: 2, op: 3, ags: 4, hpc: 5, dc: 6, kw: 7, known: 8, busy: 9, level: 10, full: 11 });
/**
 * Alle Schnelllade-Standorte für Strecken und Fahrten: Register als Bestand, Echtzeit dazu, wo ein Standort im Umkreis von 90 m meldet; Echtzeit-Standorte,
 * die im Register fehlen, kommen dazu. full = Anteil der Stunden 7–21 Uhr, in denen alles belegt war (ab 24 Stunden, sonst null).
 * @param {any[][]} register Zeilen [Breite, Länge, Adresse, Betreiber, AGS, ac, dc, hpc, kW] @param {Record<string, { op: string[], o: any[][], ids?: string[] }>} byLand @param {any} levels
 */
export function fastSites(register, byLand, levels) {
  const op = /** @type {string[]} */ ([]), ix = new Map(), opOf = (/** @type {string} */ s) => { const k = s.toLowerCase(); let i = ix.get(k); if (i == null) { ix.set(k, i = op.length); op.push(s); } return i; };
  const G = new Map(), key = (/** @type {number} */ a, /** @type {number} */ b) => `${Math.floor(a * 500)}|${Math.floor(b * 300)}`, o = /** @type {any[][]} */ ([]), used = new Set();
  for (const r of register) { if (!(r[7] + r[6])) continue; const row = [r[0], r[1], r[2], opOf(r[3]), r[4], r[7], r[6], r[8], 0, 0, 0, null]; o.push(row); const k = key(r[0], r[1]); if (!G.has(k)) G.set(k, []); G.get(k).push(row); }
  for (const x of Object.values(byLand)) x.o.forEach((r, i) => {
    const n = r[SITE.hpc] + r[SITE.dc]; if (!n) return;
    let best = null, bd = 0.09; const a = Math.floor(r[0] * 500), b = Math.floor(r[1] * 300);
    for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) for (const c of G.get(`${a + p}|${b + q}`) || []) { const d = kmBetween(r[0], r[1], c[0], c[1]); if (d < bd) { bd = d; best = c; } }
    if (!best) { best = [r[0], r[1], r[SITE.name], opOf(x.op[r[SITE.op]] || ''), r[SITE.ags], r[SITE.hpc], r[SITE.dc], r[SITE.hpc] ? 150 : 50, 0, 0, 0, null]; o.push(best); used.add(best); }
    const lost = Math.min(n, r[SITE.broken] + r[SITE.unknown]), known = n - lost, l = levels?.L?.[x.ids?.[i] ?? ''];
    best[FAST.known] += known; best[FAST.busy] += Math.min(known, r[SITE.hpcBusy] + r[SITE.dcBusy]); best[FAST.level] = levelOf(l); if (l && l[2] >= 24) best[FAST.full] = r3(l[3] / l[2]);
  });
  return { op, o };
}
/**
 * erwartete Belegung eines Standorts zur Stunde at: Landesausblick + Niveau + Abweichung von jetzt, die abklingt (wie in lib/pulse-laden-orte.js)
 * @param {any[]} s Zeile FAST @param {Array<number|null>|undefined} de Ausblick des Landes (Stunde 1 …) @param {number|null} deNow @param {number} hours Stunden ab jetzt
 */
export function siteRate(s, de, deNow, hours) {
  const i = Math.max(0, Math.round(hours)), n = i ? de?.[Math.min(i, de.length) - 1] : deNow; if (n == null) return null;
  const cur = s[FAST.known] >= 1 && deNow != null ? (s[FAST.busy] / s[FAST.known] - deNow - s[FAST.level]) * (s[FAST.known] / (s[FAST.known] + 2)) : 0;
  return r3(Math.min(1, Math.max(0, n + s[FAST.level] + cur * 0.7 ** i)));
}

/** Linie [lat, lon, lat, lon, …] mit laufenden Kilometern, gestreckt auf die Fahrstrecke @param {number[]} flat @param {number} [km] */
export function measured(flat, km) {
  const P = []; let s = 0; for (let i = 0; i + 1 < flat.length; i += 2) { if (i) s += kmBetween(flat[i - 2], flat[i - 1], flat[i], flat[i + 1]); P.push([flat[i], flat[i + 1], s]); }
  const f = km && s ? km / s : 1; for (const p of P) p[2] *= f; return P;
}
/** Standorte höchstens maxKm neben der Linie: [{ i, km, off }] nach Kilometer @param {number[][]} line measured() @param {any[][]} sites @param {number} [maxKm] */
export function alongLine(line, sites, maxKm = PLAN.corridorKm) {
  if (line.length < 2) return [];
  // Stücke in ein Raster von 0,1°, damit nicht jeder Standort gegen jedes Stück geprüft wird
  const G = new Map(), pad = maxKm / 60, out = [];
  for (let j = 1; j < line.length; j++) { const a = line[j - 1], b = line[j]; for (let p = Math.floor((Math.min(a[0], b[0]) - pad) * 10); p <= Math.floor((Math.max(a[0], b[0]) + pad) * 10); p++) for (let q = Math.floor((Math.min(a[1], b[1]) - pad) * 10); q <= Math.floor((Math.max(a[1], b[1]) + pad) * 10); q++) { const k = `${p}|${q}`; if (!G.has(k)) G.set(k, []); G.get(k).push(j); } }
  for (let i = 0; i < sites.length; i++) {
    const [la, lo] = sites[i], seg = G.get(`${Math.floor(la * 10)}|${Math.floor(lo * 10)}`); if (!seg) continue;
    let bd = maxKm, km = -1; const c = 111.2 * Math.cos(la * Math.PI / 180);
    for (const j of seg) { const a = line[j - 1], b = line[j], ax = (a[1] - lo) * c, ay = (a[0] - la) * 111.2, dx = (b[1] - a[1]) * c, dy = (b[0] - a[0]) * 111.2, L = dx * dx + dy * dy, t = L ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / L)) : 0, d = Math.hypot(ax + t * dx, ay + t * dy); if (d < bd) { bd = d; km = a[2] + t * (b[2] - a[2]); } }
    if (km >= 0) out.push({ i, km: r1(km), off: r1(bd) });
  }
  return out.sort((x, y) => x.km - y.km);
}
/**
 * Strecke auswerten: Schnelllader (ab 150 kW), größte Lücke zwischen Standorten mit mindestens minPoints Punkten, Abschnitte mit Bestand und Belegung.
 * @param {{ id: string, von: string, nach: string, km: number, min: number, bab: string[], linie: number[] }} R @param {any[][]} sites FAST @param {number} [minPoints]
 */
export function corridor(R, sites, minPoints = 4) {
  const line = measured(R.linie, R.km), hit = alongLine(line, sites).filter(h => sites[h.i][FAST.hpc] > 0), big = hit.filter(h => sites[h.i][FAST.hpc] >= minPoints);
  let gap = [0, 0], last = 0; for (const k of [...big.map(h => h.km), R.km]) { if (k - last > gap[1] - gap[0]) gap = [r1(last), r1(k)]; last = k; }
  const nSec = Math.max(1, Math.round(R.km / PLAN.section)), len = R.km / nSec;
  const sec = Array.from({ length: nSec }, (_, i) => { const s = hit.filter(h => h.km >= i * len && (h.km < (i + 1) * len || i === nSec - 1)).map(h => sites[h.i]); const known = s.reduce((a, x) => a + x[FAST.known], 0);
    return [Math.round(i * len), Math.round((i + 1) * len), s.length, s.reduce((a, x) => a + x[FAST.hpc], 0), known, s.reduce((a, x) => a + x[FAST.busy], 0), known ? r3(s.reduce((a, x) => a + x[FAST.level] * x[FAST.known], 0) / known) : 0]; });
  return { id: R.id, von: R.von, nach: R.nach, km: R.km, min: R.min, bab: R.bab, orte: hit.length, punkte: hit.reduce((a, h) => a + sites[h.i][FAST.hpc], 0), luecke: gap, abschnitte: sec };
}

const median = (/** @type {number[]} */ a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const sizeOf = (/** @type {number} */ ew) => { let i = 0; while (i < PLAN.size.length && ew >= PLAN.size[i]) i++; return i; };
/** Spitzenstunde eines Profils: höchstes Mittel je Uhrzeit (Werktage und Wochenende getrennt, mindestens 2 Messungen), null ohne Grundlage @param {Array<[number, number]|null>|undefined} arr */
export function peakOf(arr) {
  if (!Array.isArray(arr)) return null; let best = /** @type {number|null} */ (null);
  for (const days of [[0, 1, 2, 3, 4], [5, 6]]) for (let h = 0; h < 24; h++) { let s = 0, n = 0; for (const d of days) { const c = arr[d * 24 + h]; if (c) { s += c[0] * c[1]; n += c[1]; } } if (n >= 2 && (best == null || s / n > best)) best = s / n; }
  return best == null ? null : r3(best);
}
/** Spalten in laden/ausbau.json */
export const NEED = Object.freeze({ ags: 0, name: 1, ew: 2, ac: 3, dc: 4, hpc: 5, pAc: 6, pDc: 7, pHpc: 8, fAc: 9, fDc: 10, fHpc: 11 });
/**
 * Bedarf je Gemeinde und Klasse in Ladepunkten, das Größere aus zwei Rechnungen: Versorgung (Median der Ladepunkte je Einwohner in Gemeinden gleicher Größe) und
 * Auslastung (so viele Punkte mehr, dass die Spitzenstunde auf PLAN.target sinkt; nur mit eigenem Profil).
 * @param {Record<string, any[]>} gem [Name, Einwohner, …] je AGS @param {Record<string, number[]>} stock [ac, dc, hpc] je AGS @param {any} profile
 */
export function needs(gem, stock, profile) {
  const per = Array.from({ length: PLAN.size.length + 1 }, () => /** @type {number[][]} */ ([[], [], []])), E = Object.entries(gem).filter(([, g]) => g[1] > 0);
  for (const [a, g] of E) { const s = stock[a] || [0, 0, 0], k = sizeOf(g[1]); for (let c = 0; c < 3; c++) per[k][c].push(s[c] / g[1] * 1e4); }
  const med = per.map(x => x.map(v => r1(median(v))));
  const rows = E.map(([a, g]) => { const s = stock[a] || [0, 0, 0], k = sizeOf(g[1]), pk = CLS.map(c => (s[CLS.indexOf(c)] >= LADEN.minPoints ? peakOf(profile?.g?.[a]?.[c]) : null));
    const miss = CLS.map((c, i) => Math.round(Math.max(0, med[k][i] * g[1] / 1e4 - s[i], pk[i] != null && /** @type {number} */ (pk[i]) > PLAN.target[c] ? s[i] * (/** @type {number} */ (pk[i]) / PLAN.target[c] - 1) : 0)));
    return [a, g[0], g[1], ...s, ...pk, ...miss]; });
  return { median: med, groessen: PLAN.size, ziel: PLAN.target, g: rows };
}

export const TRIP = Object.freeze({ start: 80, min: 10, max: 80, per: 30, /** Halt, Anstecken, Bezahlen (Min.) */ fix: 5, /** Wartezeit, wenn alles belegt ist (Min.) */ wait: 20, minPoints: 2 });
/**
 * Ladestopps für eine Fahrt: kürzeste Gesamtzeit aus Laden, Umweg, Halt und erwarteter Wartezeit. Reichweite = km mit vollem Akku; geladen wird bis höchstens
 * o.max %; o.per = Minuten für 10 → 80 % an einem 150-kW-Lader (schwächere dauern entsprechend länger). null, wenn eine Lücke nicht zu schaffen ist.
 * @param {{ km: number, min: number }} trip @param {Array<{ i: number, km: number, off: number }>} hits alongLine() @param {any[][]} sites FAST
 * @param {{ range: number, start?: number, min?: number, max?: number, per?: number }} opt @param {(s: any[], hours: number) => number|null} rateAt Belegung nach Stunden ab Abfahrt
 */
export function planStops(trip, hits, sites, opt, rateAt) {
  const o = { ...TRIP, ...opt }, perKm = o.per / (0.7 * o.range), cap = (o.max - o.min) / 100 * o.range, C = hits.filter(h => sites[h.i][FAST.hpc] >= TRIP.minPoints);
  const nodes = [{ km: 0, off: 0, i: -1 }, ...C, { km: trip.km, off: 0, i: -2 }], N = nodes.length;
  // Zustand je Halt: Rest-Reichweite über dem Minimum bei Ankunft; behalten wird die schnellste Kette (Restladung in Minuten angerechnet)
  /** @type {Array<null|{ t: number, left: number, from: number, min: number, p: number|null, load: number }>} */
  const best = new Array(N).fill(null); best[0] = { t: 0, left: (o.start - o.min) / 100 * o.range, from: -1, min: 0, p: null, load: 0 };
  for (let j = 1; j < N; j++) for (let k = 0; k < j; k++) {
    const A = best[k]; if (!A) continue; const a = nodes[k], b = nodes[j], d = b.km - a.km + a.off + b.off; if (d > Math.max(cap, k ? 0 : A.left) || (k && d < 1)) continue;
    const drive = d * trip.min / trip.km; let t = A.t + drive, left = A.left - d, p = /** @type {number|null} */ (null), min = 0, load = 0;
    if (k) { const s = sites[a.i]; p = rateAt(s, A.t / 60); load = Math.max(0, d - A.left); if (!load) continue; min = load * perKm * Math.max(1, 150 / Math.max(50, s[FAST.kw] || 150)); t += o.fix + min + (p == null ? 0.3 : fullChance(p, s[FAST.hpc])) * o.wait; left = 0; }
    if (left < 0) continue;
    const c = best[j], cost = t - left * perKm; if (!c || cost < c.t - c.left * perKm) best[j] = { t, left, from: k, min, p, load };
  }
  const end = best[N - 1]; if (!end) return null;
  const stops = []; for (let j = N - 1; best[j] && /** @type {any} */ (best[j]).from > 0; j = /** @type {any} */ (best[j]).from) { const e = /** @type {any} */ (best[j]), k = e.from, A = /** @type {any} */ (best[k]);
    stops.unshift({ i: nodes[k].i, km: nodes[k].km, off: nodes[k].off, arrive: Math.round(A.t), soc: Math.round(o.min + A.left / o.range * 100), to: Math.round(o.min + (A.left + e.load) / o.range * 100), min: Math.round(e.min), rate: e.p, full: e.p == null ? null : r3(fullChance(e.p, sites[nodes[k].i][FAST.hpc])) }); }
  return { stops, total: Math.round(end.t), soc: Math.round(o.min + end.left / o.range * 100) };
}
