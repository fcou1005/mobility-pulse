// @ts-check
// Mobility Pulse — Ladestationen (28.12.2026): Standorte mit Stand jetzt und eine Prognose, die überall geht.
// Bis 28.12.2026 zeigte die Seite nur Summen je Gemeinde in „Meine Stadt“, und die Prognose brauchte zwei Messungen je Wochenstunde und Gemeinde, also
// zwei Wochen und genug Ladepunkte. Jetzt gibt der deutsche Tagesverlauf die Form vor (alle Ladepunkte, nach wenigen Tagen stabil) und die Gemeinde ihr
// Niveau. Rückblick 25.–28.12.2026, 396 Gemeinden, Tagesverlauf nur aus den anderen Tagen, mittlerer Abstand der Belegung in Prozentpunkten gegen „wie
// jetzt“: Schnellladen +1 Std. 5,8 gegen 6,2, +3 Std. 6,7 gegen 8,7, +6 Std. 7,2 gegen 12,8, +12 Std. 7,8 gegen 17,4; Normalladen +6 Std. 3,4 gegen 4,7.
// Reine Funktionen; Abruf in scripts/collect/32-laden.mjs, Ansicht web/laden.js, Handbuch handbuch/laden.md.
import { hashStr } from './pulse-core-base.js';
import { LADEN, agsOfArs, hourOfWeek, keyOf, rate, refOf } from './pulse-laden.js';

/** keep: Gewicht von „wie jetzt“ nach einer Stunde, danach keep² , keep³ … (28.12.2026: +1 Std. bei Normalladen vorher schlechter als „wie jetzt“, live 7,3 gegen
 *  5,2 Punkte; Rückblick +1 Std. ab 60 Ladepunkten jetzt ac 1,39 statt 1,57, dc 2,19 statt 2,39, hpc 3,66 statt 3,76; ab +6 Std. gleich).
 *  decay: so viel der Abweichung von jetzt bleibt je Stunde; kOwn, kOff: Messungen, ab denen eigenes Wochenprofil bzw. Niveau zur Hälfte zählen */
export const ORTE = Object.freeze({ decay: 0.8, kOwn: 4, kOff: 6, hours: 24, keep: Object.freeze({ ac: 0.7, dc: 0.7, hpc: 0.3 }) });
const round3 = (/** @type {number} */ x) => Math.round(x * 1000) / 1000, clamp = (/** @type {number} */ x) => Math.min(1, Math.max(0, x));
const isWe = (/** @type {number} */ d) => d >= 5;

/**
 * Deutscher Tagesverlauf für die Stunde at: Wochenstunde mit genug Messungen, sonst dieselbe Uhrzeit an Tagen gleicher Art, sonst an allen Tagen.
 * @param {any} profile @param {string} cls @param {number} at @param {string} tz @returns {number|null}
 */
export function nationalAt(profile, cls, at, tz) {
  const a = profile?.g?.DE?.[cls]; if (!a) return null;
  const w = hourOfWeek(at, tz), h = w % 24, d = Math.floor(w / 24); if (a[w]?.[1] >= LADEN.minN) return a[w][0];
  const all = [0, 1, 2, 3, 4, 5, 6].filter(x => a[x * 24 + h]).map(x => /** @type {[number, number]} */ ([x, a[x * 24 + h][0]])), same = all.filter(([x]) => isWe(x) === isWe(d)), use = same.length ? same : all;
  return use.length ? use.reduce((s, x) => s + x[1], 0) / use.length : null;
}
/** Niveau einer Gemeinde gegenüber Deutschland aus ihrem Profil (geschrumpft), null ohne Profil @param {any} profile @param {string} ags @param {string} cls @returns {number|null} */
export function offsetOf(profile, ags, cls) {
  const a = profile?.g?.[ags]?.[cls], n = profile?.g?.DE?.[cls]; if (!a || !n) return null;
  let s = 0, c = 0; for (let i = 0; i < 168; i++) if (a[i] && n[i]) { s += a[i][0] - n[i][0]; c++; }
  return c ? s / (c + ORTE.kOff) : null;
}
/**
 * Prognose der Belegung für die nächsten Stunden: deutscher Verlauf + Niveau der Gemeinde + Abweichung von jetzt, die abklingt; hat die Gemeinde für die
 * Wochenstunde eigene Messungen, zählen sie mit. Ohne deutschen Verlauf null.
 * @param {any} profile @param {string} ags @param {string} cls @param {number} now @param {string} tz @param {number|null} current @param {number} [hours] @returns {Array<number|null>}
 */
export function outlook(profile, ags, cls, now, tz, current, hours = 12) {
  const n0 = nationalAt(profile, cls, now, tz), off = ags === 'DE' ? 0 : offsetOf(profile, ags, cls), out = [];
  const o = off ?? (current != null && n0 != null ? (current - n0) / 2 : 0), dev = current != null && n0 != null ? current - n0 - o : 0;
  for (let i = 1; i <= hours; i++) {
    const at = (Math.floor(now / 3600e3) + i) * 3600e3, n = nationalAt(profile, cls, at, tz); if (n == null) { out.push(null); continue; }
    const own = ags === 'DE' ? null : profile?.g?.[ags]?.[cls]?.[hourOfWeek(at, tz)], w = own && own[1] >= LADEN.minN ? own[1] / (own[1] + ORTE.kOwn) : 0;
    const m = (1 - w) * (n + o) + w * (own?.[0] ?? 0) + dev * ORTE.decay ** i, k = current == null ? 0 : (/** @type {any} */ (ORTE.keep)[cls] ?? 0) ** i;
    out.push(round3(clamp((1 - k) * m + k * (current ?? 0))));
  }
  return out;
}
/** Prognose für eine Gemeinde ohne eigenes Profil im Browser: deutscher Ausblick und Belegung jetzt @param {Array<number|null>|undefined} de @param {number|null} deNow @param {number|null} current @param {string} [cls] @returns {Array<number|null>} */
export function outlookFrom(de, deNow, current, cls = '') {
  const d = current != null && deNow != null ? current - deNow : 0;
  return (de || []).map((n, i) => { if (n == null) return null; const k = current == null ? 0 : (/** @type {any} */ (ORTE.keep)[cls] ?? 0) ** (i + 1); return round3(clamp((1 - k) * (n + d / 2 + (d / 2) * ORTE.decay ** (i + 1)) + k * (current ?? 0))); });
}
/** Prognose je Gemeinde und Klasse aus laden/lage.json: eigene, sonst aus dem deutschen Verlauf @param {any} L @param {string} ags @param {string} cls */
export const outlookOf = (L, ags, cls) => (L?.prog?.[ags]?.[cls] ?? (rate(L?.g?.[ags]?.[cls]) == null ? undefined : outlookFrom(L?.prog?.DE?.[cls], rate(L?.sum?.[cls]), rate(L.g[ags][cls]), cls)));

/** deutschen Verlauf aus vorhandenen Gemeinde-Profilen ableiten (einmal, bis eigene Messungen für DE da sind) @param {any} profile */
export function seedNational(profile) {
  if (!profile?.g || profile.g.DE) return profile;
  const DE = /** @type {any} */ ({}), G = Object.values(profile.g);
  for (const cls of LADEN.classes) { const rows = G.map(g => g[cls]).filter(Array.isArray); if (rows.length < 20) continue; DE[cls] = Array.from({ length: 168 }, (_, i) => { const v = rows.map(r => r[i]).filter(Boolean); return v.length >= 20 ? [round3(v.reduce((s, x) => s + x[0], 0) / v.length), Math.max(...v.map(x => x[1]))] : null; }); }
  return Object.keys(DE).length ? { ...profile, g: { ...profile.g, DE } } : profile;
}

const clean = (/** @type {unknown} */ s) => String(s ?? '').replace(/\s+/g, ' ').trim();
/** Kennung eines Standorts im Stamm @param {any} l */
export const siteId = (l) => hashStr(`${l?.source ?? ''}|${l?.original_id ?? l?.id}`);
/** Anzeige-Adresse: Straße, sonst Name @param {any} l */
const addressOf = (l) => clean(l?.address) || clean(l?.name);
/**
 * Standorte fortschreiben: s[Kennung] = [Breite, Länge, Adresse, Betreiber, Ort], o[Ladepunkt] = Kennung. Standorte ohne Koordinate fallen weg.
 * @param {{ s?: Record<string, any[]>, o?: Record<string, string> }|null} prev @param {any[]} locations
 */
export function addSites(prev, locations) {
  const s = { ...(prev?.s || {}) }, o = { ...(prev?.o || {}) };
  for (const l of locations || []) {
    const lat = +(l?.coordinates?.lat ?? l?.coordinates?.latitude), lon = +(l?.coordinates?.lon ?? l?.coordinates?.longitude), id = siteId(l), ok = Number.isFinite(lat) && Number.isFinite(lon) && !!agsOfArs(l?.official_region_code);
    if (ok) s[id] = [Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5, addressOf(l), clean(l?.operator?.name) || clean(l?.owner?.name), clean(l?.city)]; else delete s[id];
    for (const e of l?.evses || []) { const k = keyOf(e); if (!k) continue; if (ok && (!e.presence || e.presence === 'PRESENT')) o[k] = id; else if (o[k] === id) delete o[k]; }
  }
  return { s, o };
}

/** Spalten eines Standorts in laden/orte/<Land>.json */
export const SITE = Object.freeze({ lat: 0, lon: 1, name: 2, op: 3, ags: 4, ac: 5, acBusy: 6, dc: 7, dcBusy: 8, hpc: 9, hpcBusy: 10, broken: 11, unknown: 12 });
/**
 * Stand je Standort, aufgeteilt nach Bundesland (erste zwei Stellen der AGS): { [Land]: { op: [Betreiber], o: [Zeile wie SITE], ids: [Kennung, nur für den Sammler] } }.
 * @param {{ evse: Record<string, any[]>, s?: Record<string, any[]>, o?: Record<string, string> }} stamm @param {Array<{ site: string, ref: string, status: string }>} entries
 */
export function sitesByLand(stamm, entries) {
  const byRef = new Map(), norm = (/** @type {string} */ x) => String(x).replace(/\*/g, '').toUpperCase(), stat = new Map();
  for (const [k, v] of Object.entries(stamm?.evse || {})) if (v[2]) byRef.set(v[2], k);
  for (const e of entries || []) { const k = byRef.get(refOf(e.site, e.ref)) ?? norm(e.ref); if (stamm?.evse?.[k] && !stat.has(k)) stat.set(k, e.status); }
  const R = /** @type {Map<string, any[]>} */ (new Map());
  for (const [k, id] of Object.entries(stamm?.o || {})) {
    const ev = stamm.evse[k], s = stamm.s?.[id]; if (!ev || !s) continue;
    const st = stat.get(k); if (st && LADEN.gone.includes(st)) continue;
    let r = R.get(id); if (!r) R.set(id, r = [s[0], s[1], s[2], s[3], ev[0], 0, 0, 0, 0, 0, 0, 0, 0]);
    const c = ev[1] === 'hpc' ? SITE.hpc : ev[1] === 'dc' ? SITE.dc : SITE.ac; r[c]++;
    if (!st || LADEN.unknown.includes(st)) r[SITE.unknown]++; else if (LADEN.busy.includes(st)) r[c + 1]++; else if (LADEN.broken.includes(st)) r[SITE.broken]++;
  }
  const out = /** @type {Record<string, { op: string[], o: any[][], ids: string[] }>} */ ({}), ix = /** @type {Record<string, Map<string, number>>} */ ({});
  for (const [id, r] of R) {
    const land = String(r[SITE.ags]).slice(0, 2), O = (out[land] ||= { op: [], o: [], ids: [] }), m = (ix[land] ||= new Map()), key = r[SITE.op].toLowerCase();
    let i = m.get(key); if (i == null) { m.set(key, i = O.op.length); O.op.push(r[SITE.op]); } r[SITE.op] = i; O.o.push(r); O.ids.push(id);
  }
  return out;
}
/** Name und Mittelpunkt je Gemeinde aus ihren Standorten: { [ags]: [Name, Breite, Länge] } @param {{ evse: Record<string, any[]>, s?: Record<string, any[]>, o?: Record<string, string> }} stamm */
export function places(stamm) {
  const A = /** @type {Record<string, { n: number, lat: number, lon: number, c: Map<string, number>, seen: Set<string> }>} */ ({});
  for (const [k, id] of Object.entries(stamm?.o || {})) {
    const ags = stamm.evse[k]?.[0], s = stamm.s?.[id]; if (!ags || !s) continue;
    const a = (A[ags] ||= { n: 0, lat: 0, lon: 0, c: new Map(), seen: new Set() }); if (a.seen.has(id)) continue; a.seen.add(id);
    a.n++; a.lat += s[0]; a.lon += s[1]; if (s[4]) a.c.set(s[4], (a.c.get(s[4]) || 0) + 1);
  }
  return Object.fromEntries(Object.entries(A).map(([ags, a]) => [ags, [[...a.c].sort((x, y) => y[1] - x[1] || x[0].length - y[0].length)[0]?.[0] || ags, Math.round(a.lat / a.n * 1e4) / 1e4, Math.round(a.lon / a.n * 1e4) / 1e4]]));
}

/** Zahlen eines Standorts: alle Ladepunkte, belegt, frei, größte Klasse @param {any[]} r */
export function siteNow(r) {
  const n = r[SITE.ac] + r[SITE.dc] + r[SITE.hpc], busy = r[SITE.acBusy] + r[SITE.dcBusy] + r[SITE.hpcBusy], known = n - r[SITE.unknown];
  const free = Math.max(0, known - busy - r[SITE.broken]);
  return { n, busy, free, broken: r[SITE.broken], unknown: r[SITE.unknown], cls: r[SITE.hpc] ? 'hpc' : r[SITE.dc] ? 'dc' : 'ac', state: !known ? 'unknown' : free ? 'free' : busy ? 'full' : 'broken' };
}
/** Betreiber mit Standorten, Ladepunkten, belegt, gestört, nach Ladepunkten @param {any[][]} rows @param {string[]} ops */
export function byOperator(rows, ops) {
  const m = new Map(); for (const r of rows) { const x = siteNow(r), a = m.get(r[SITE.op]) || { op: ops[r[SITE.op]] || '', sites: 0, n: 0, busy: 0, broken: 0, unknown: 0, hpc: 0 }; a.sites++; a.n += x.n; a.busy += x.busy; a.broken += x.broken; a.unknown += x.unknown; a.hpc += r[SITE.hpc]; m.set(r[SITE.op], a); }
  return [...m.values()].sort((a, b) => b.n - a.n);
}
/** Betreiber in ganz Deutschland aus den Standorten je Bundesland: [Name, Standorte, Ladepunkte, belegt, gestört, ohne Meldung, HPC], die größten zuerst @param {Record<string, { op: string[], o: any[][] }>} byLand @param {number} [top] */
export function operatorsAll(byLand, top = 60) {
  const m = new Map(); for (const x of Object.values(byLand)) for (const o of byOperator(x.o, x.op)) { const k = o.op.toLowerCase(), a = m.get(k) || [o.op, 0, 0, 0, 0, 0, 0]; [o.sites, o.n, o.busy, o.broken, o.unknown, o.hpc].forEach((v, i) => { a[i + 1] += v; }); m.set(k, a); }
  return [...m.values()].sort((a, b) => b[2] - a[2]).slice(0, top);
}
