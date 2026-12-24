// @ts-check
// Mobility Pulse — Ladepunkte (22.12.2026): Belegung öffentlicher Ladepunkte je Gemeinde aus der OCPDB von MobiData BW
// (https://api.mobidata-bw.de/ocpdb, offen, ohne Konto; Echtzeit der Betreiber aus der Mobilithek, AFIR/DATEX II).
// Stamm: Ladepunkt → [AGS, Leistungsklasse, Kennung] aus /v1/locations der Echtzeit-Quellen. Lage: ein Abruf aller Status im
// DATEX-II-Format (/datex/v3.5/json/realtime, 24.12.2026; vorher 23 Seiten /v1/evses, an der Drosselung gescheitert), zugeordnet über
// Standort-Kennung und Ladepunkt-Kennung. Frei = Bestand − belegt − gestört. Profil je Wochenstunde (gleitend) und Prognose.
// Reine Funktionen; Abruf in scripts/collect/32-laden.mjs. Handbuch: handbuch/laden.md.
import { offsetMs } from './pulse-zone.js';
import { hashStr } from './pulse-core-base.js';

export const LADEN = Object.freeze({
  base: 'https://api.mobidata-bw.de/ocpdb/api/public/v1/',
  page: 5000,
  /** alle Status aller Quellen in einem Abruf (relativ zu base) */
  export: '../datex/v3.5/json/realtime',
  hpcKw: 150,
  /** Lizenzen, die Speichern und Weitergeben erlauben (Quellen ohne Angabe bleiben draußen) */
  licenses: Object.freeze(['cc-zero', 'cc-by/4.0']),
  busy: Object.freeze(['CHARGING', 'BLOCKED', 'RESERVED']),
  broken: Object.freeze(['OUTOFORDER', 'INOPERATIVE']),
  unknown: Object.freeze(['UNKNOWN']),
  /** nicht (mehr) vorhanden: zählen nicht zum Bestand */
  gone: Object.freeze(['REMOVED', 'PLANNED']),
  /** Anteil des Bestands, den ein Status-Abruf mindestens abdecken muss, sonst gilt er als lückenhaft */
  minMatch: 0.5,
  classes: Object.freeze(['ac', 'dc', 'hpc']),
  /** Glättung des Wochenstunden-Profils (Gewicht der neuen Messung) */
  alpha: 0.25,
  /** Messungen je Wochenstunde, ab denen das Profil als belastbar gilt */
  minN: 2,
  /** Abweichung der letzten Messung klingt je Stunde um diesen Faktor ab (wie die ÖPNV-Prognose) */
  decay: 0.5,
  /** Mindestzahl Ladepunkte einer Klasse, damit eine Quote gezeigt wird */
  minPoints: 4,
  /** ältere Lage zeigt die Seite nicht mehr */
  staleMs: 6 * 3600e3,
});

/** AGS (8 Stellen) aus dem Regionalschlüssel (12 Stellen: Land, Bezirk, Kreis, Verband, Gemeinde) @param {unknown} ars */
export function agsOfArs(ars) {
  const s = String(ars ?? '');
  return /^\d{12}$/.test(s) ? s.slice(0, 5) + s.slice(9) : null;
}

/** Leistungsklasse eines Ladepunkts: hpc (DC ab 150 kW), dc (DC darunter), ac @param {any} evse */
export function classOf(evse) {
  let dc = false, kw = 0;
  for (const c of evse?.connectors || []) {
    if (String(c?.power_type || '').startsWith('DC')) dc = true;
    kw = Math.max(kw, (Number(c?.max_electric_power) || 0) / 1000);
  }
  return dc ? (kw >= LADEN.hpcKw ? 'hpc' : 'dc') : 'ac';
}

/** Quellen mit Echtzeit und offener Lizenz aus /v1/sources @param {any[]} sources */
export function openRealtime(sources) {
  return (sources || []).filter(s => s?.realtime_status === 'ACTIVE' && LADEN.licenses.includes(s?.attribution_license)).map(s => ({ uid: String(s.uid), name: String(s.name || s.uid), license: String(s.attribution_license), by: s.attribution_contributor || null, url: s.public_url || null }));
}

/** Schlüssel eines Ladepunkts: EVSE-ID (dieselbe Säule kommt über mehrere Quellen, z. B. Betreiber und Roaming-Plattform), sonst uid @param {any} e */
export const keyOf = (e) => (e?.evse_id ? String(e.evse_id).replace(/\*/g, '').toUpperCase() : e?.uid != null ? `#${e.uid}` : null);

const norm = (/** @type {unknown} */ s) => String(s).replace(/\*/g, '').toUpperCase();
/** kurze Kennung aus Standort- und Ladepunkt-Kennung der Quelle, wie sie der Status-Export nennt @param {unknown} site @param {unknown} ref */
export const refOf = (site, ref) => hashStr(`${site}|${ref}`);

/**
 * Stamm fortschreiben: Standorte (mit Ladepunkten) → evse[Schlüssel] = [AGS, Klasse, Kennung?]; entfernte Ladepunkte (presence ≠ PRESENT)
 * fallen heraus. Die Kennung entfällt, wenn die Ladepunkt-Kennung der Quelle schon dem Schlüssel entspricht (EnBW, Tesla).
 * @param {{ evse?: Record<string, Entry> }|null} stamm @param {any[]} locations
 */
export function addLocations(stamm, locations) {
  const evse = { ...(stamm?.evse || {}) };
  for (const l of locations || []) {
    const ags = agsOfArs(l?.official_region_code);
    for (const e of l?.evses || []) {
      const k = keyOf(e); if (!k) continue;
      if (!ags || (e.presence && e.presence !== 'PRESENT')) { delete evse[k]; continue; }
      evse[k] = l.original_id && e.original_uid && norm(e.original_uid) !== k ? [ags, classOf(e), refOf(l.original_id, e.original_uid)] : [ags, classOf(e)];
    }
  }
  return { evse };
}
/** @typedef {[string, string, string?]} Entry AGS, Leistungsklasse, Kennung */

/**
 * Status-Export (DATEX II) → Einträge je Ladepunkt; null, wenn die Antwort nicht so aussieht.
 * @param {any} json @returns {Array<{ site: string, ref: string, status: string }>|null}
 */
export function statusEntries(json) {
  const sites = json?.payload?.aegiEnergyInfrastructureStatusPublication?.energyInfrastructureSiteStatus;
  if (!Array.isArray(sites)) return null;
  const out = [];
  for (const s of sites) for (const st of s?.energyInfrastructureStationStatus || []) for (const r of st?.refillPointStatus || []) {
    const p = r?.aegiRefillPointStatus, ref = p?.reference?.idG;
    if (ref != null) out.push({ site: String(s?.reference?.idG ?? ''), ref: String(ref), status: String(p?.status?.value || 'unknown').toUpperCase() });
  }
  return out;
}

/** Bestand je Gemeinde und Klasse aus dem Stamm: { [ags]: { ac: n, dc: n, hpc: n } } @param {{ evse: Record<string, Entry> }} stamm */
export function stock(stamm) {
  /** @type {Record<string, Record<string, number>>} */
  const out = {};
  for (const [ags, cls] of Object.values(stamm?.evse || {})) { const g = (out[ags] ||= { ac: 0, dc: 0, hpc: 0 }); g[cls] = (g[cls] || 0) + 1; }
  return out;
}

/**
 * Lage: Bestand, belegt, gestört, unbekannt je Gemeinde und Klasse aus den Einträgen des Status-Exports. Ladepunkte, die der Stamm nicht
 * kennt, zählen nicht (noch nicht im Stamm oder ohne Gemeinde); doppelte (mehrere Quellen) einmal; entfernte und geplante nicht zum Bestand.
 * @param {{ evse: Record<string, Entry> }} stamm @param {Array<{ site: string, ref: string, status: string }>} entries
 * @returns {{ g: Record<string, Record<string, Row>>, matched: number, total: number }} g[ags][Klasse] = [Bestand, belegt, gestört, unbekannt]
 */
export function tally(stamm, entries) {
  /** @type {Record<string, Record<string, Row>>} */
  const out = {};
  for (const [ags, g] of Object.entries(stock(stamm))) out[ags] = Object.fromEntries(Object.entries(g).filter(([, n]) => n > 0).map(([k, n]) => [k, /** @type {Row} */ ([n, 0, 0, 0])]));
  const byRef = new Map();
  for (const [k, v] of Object.entries(stamm?.evse || {})) if (v[2]) byRef.set(v[2], k);
  const seen = new Set();
  for (const e of entries || []) {
    const k = byRef.get(refOf(e.site, e.ref)) ?? norm(e.ref), hit = stamm?.evse?.[k];
    if (!hit || seen.has(k)) continue; seen.add(k);
    const row = out[hit[0]]?.[hit[1]]; if (!row) continue;
    if (LADEN.gone.includes(e.status)) row[0]--; else if (LADEN.busy.includes(e.status)) row[1]++; else if (LADEN.broken.includes(e.status)) row[2]++; else if (LADEN.unknown.includes(e.status)) row[3]++;
  }
  return { g: out, matched: seen.size, total: (entries || []).length };
}
/** @typedef {[number, number, number, number]} Row Bestand, belegt, gestört, unbekannt */

/** Belegungsquote belegt ÷ (Bestand − gestört − unbekannt), null bei zu wenigen Ladepunkten @param {number[]|undefined} row */
export function rate(row) {
  if (!row) return null; const ok = row[0] - (row[2] || 0) - (row[3] || 0);
  return ok >= LADEN.minPoints ? (row[1] || 0) / ok : null;
}

/** Wochenstunde 0–167 (Montag 0 Uhr = 0) in der Zeitzone tz @param {number} ms @param {string} tz */
export function hourOfWeek(ms, tz) {
  const d = new Date(ms + offsetMs(ms, tz));
  return ((d.getUTCDay() + 6) % 7) * 24 + d.getUTCHours();
}

/**
 * Profil je Gemeinde, Klasse und Wochenstunde fortschreiben: [Quote, Zahl der Messungen]; gleitender Mittelwert (alpha), die ersten
 * Messungen als einfacher Mittelwert. Höchstens eine Messung je Stunde (lastHour).
 * @param {any} profile { at, lastHour, g: { [ags]: { [cls]: Array<[number, number]|null> } } } @param {ReturnType<typeof tally>['g']} t @param {number} at @param {string} tz
 */
export function updateProfile(profile, t, at, tz) {
  const how = hourOfWeek(at, tz), hourKey = Math.floor(at / 3600e3), p = { at, lastHour: profile?.lastHour ?? null, g: { ...(profile?.g || {}) } };
  if (p.lastHour === hourKey) return { ...p, at: profile?.at ?? at };
  p.lastHour = hourKey;
  for (const [ags, byCls] of Object.entries(t)) {
    const g = { ...(p.g[ags] || {}) };
    for (const [cls, row] of Object.entries(byCls)) {
      const r = rate(row); if (r == null) continue;
      const arr = (g[cls] || new Array(168).fill(null)).slice(), cur = arr[how];
      if (!cur) arr[how] = [round3(r), 1];
      else { const n = cur[1] + 1, w = Math.max(LADEN.alpha, 1 / n); arr[how] = [round3(cur[0] + w * (r - cur[0])), n]; }
      g[cls] = arr;
    }
    p.g[ags] = g;
  }
  return p;
}
const round3 = (/** @type {number} */ x) => Math.round(x * 1000) / 1000;

/**
 * Prognose der nächsten Stunden je Klasse: Profil der Wochenstunde plus Abweichung der aktuellen Messung, die je Stunde um decay abklingt.
 * Ohne belastbares Profil (weniger als minN Messungen) für die Stunde null.
 * @param {any} profile @param {string} ags @param {string} cls @param {number} now @param {string} tz @param {number|null} current aktuelle Quote @param {number} [hours]
 * @returns {Array<{ at: number, rate: number|null, n: number }>}
 */
export function forecast(profile, ags, cls, now, tz, current, hours = 12) {
  const arr = profile?.g?.[ags]?.[cls] || null, h0 = arr?.[hourOfWeek(now, tz)], dev = current != null && h0 && h0[1] >= LADEN.minN ? current - h0[0] : 0, out = [];
  for (let i = 1; i <= hours; i++) {
    const at = (Math.floor(now / 3600e3) + i) * 3600e3, c = arr?.[hourOfWeek(at, tz)];
    out.push({ at, rate: c && c[1] >= LADEN.minN ? Math.min(1, Math.max(0, round3(c[0] + dev * LADEN.decay ** i))) : null, n: c?.[1] || 0 });
  }
  return out;
}

/** Treffer der Prognose (24.12.2026, LD-3): Horizonte in Stunden und Zahl der Gemeinden mit den meisten Ladepunkten, die verglichen werden */
export const CHECK = Object.freeze({ hours: [1, 6], top: 100, minN: 100 });

/**
 * Vorhersagen vormerken und erreichte Stunden mit der Messung vergleichen. pend = [Zielstunde, Horizont, AGS, Klasse, Prognose, Quote beim
 * Vorhersagen („wie jetzt“)], sum[Horizont] = [Vergleiche, Abstand Prognose, Abstand „wie jetzt“]. Verpasste Stunden verfallen.
 * @param {any} prevCheck @param {Record<string, Record<string, number[]>>} t Lage @param {Record<string, Record<string, Array<number|null>>>} prog @param {number} at
 */
export function checkForecast(prevCheck, t, prog, at) {
  const now = Math.floor(at / 3600e3), sum = /** @type {Record<string, number[]>} */ ({});
  for (const h of CHECK.hours) sum[h] = [...(prevCheck?.sum?.[h] || [0, 0, 0])];
  const pend = [];
  for (const p of prevCheck?.pend || []) {
    const [target, h, ags, cls, pred, naive] = p;
    if (target > now) { pend.push(p); continue; }
    const actual = target === now ? rate(t[ags]?.[cls]) : null;
    if (actual == null || !sum[h]) continue;
    sum[h] = [sum[h][0] + 1, round3(sum[h][1] + Math.abs(pred - actual)), round3(sum[h][2] + Math.abs(naive - actual))];
  }
  const have = new Set(pend.map(p => `${p[0]}|${p[1]}|${p[2]}|${p[3]}`));
  for (const [ags, byCls] of Object.entries(prog || {})) for (const [cls, F] of Object.entries(byCls)) {
    const cur = rate(t[ags]?.[cls]); if (cur == null) continue;
    for (const h of CHECK.hours) if (F[h - 1] != null && !have.has(`${now + h}|${h}|${ags}|${cls}`)) pend.push([now + h, h, ags, cls, F[h - 1], round3(cur)]);
  }
  return { pend, sum };
}
/** mittlerer Abstand je Horizont, erst ab CHECK.minN Vergleichen @param {any} check @returns {Record<string, { n: number, mae: number, naiv: number }>} */
export function checkScore(check) {
  return Object.fromEntries(Object.entries(check?.sum || {}).filter(([, v]) => /** @type {number[]} */ (v)[0] >= CHECK.minN)
    .map(([h, v]) => { const [n, a, b] = /** @type {number[]} */ (v); return [h, { n, mae: round3(a / n), naiv: round3(b / n) }]; }));
}

/** Summen über alle Gemeinden je Klasse [Bestand, belegt, gestört, unbekannt] @param {ReturnType<typeof tally>['g']} t */
export function summary(t) {
  const sum = { ac: [0, 0, 0, 0], dc: [0, 0, 0, 0], hpc: [0, 0, 0, 0] };
  for (const byCls of Object.values(t)) for (const [cls, row] of Object.entries(byCls)) { const s = /** @type {any} */ (sum)[cls]; if (s) for (let i = 0; i < 4; i++) s[i] += row[i]; }
  return sum;
}

/** ist die Lage noch frisch genug zum Zeigen? @param {number|undefined} at @param {number} now */
export const fresh = (at, now) => !!at && now - at <= LADEN.staleMs;

/** die nächsten n Prognose-Stunden ab jetzt (prog[0] ist die erste volle Stunde nach at) @param {Array<number|null>|undefined} prog @param {number} at @param {number} now @param {number} n */
export function upcoming(prog, at, now, n) {
  const h0 = Math.floor(at / 3600e3), skip = Math.max(0, Math.floor(now / 3600e3) - h0);
  return (prog || []).slice(skip, skip + n).map((r, i) => ({ at: (h0 + skip + i + 1) * 3600e3, rate: r }));
}
