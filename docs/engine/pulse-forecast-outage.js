// @ts-check
// Ausfallstunden je Gruppe (24.11.2026): Stunden, in denen die Quelle einer Gruppe mindestens einen Lauf lang nicht geliefert hat, aus history/<Tag>.json
// (series[Gruppe].total je Lauf, null = Quelle im Fehler). In solchen Stunden fehlen Fahrtbeginne, während Fahrzeugminuten zum Teil gezählt sind;
// nach einem Ausfall erscheinen Fahrzeuge an neuen Orten, ein Teil davon zählt als Fahrt. Rückblick 2.–23.11.2026: Stunden mit 1–2 von 3 Läufen im
// Fehler Ist ÷ Erwartung 0,92–0,94, Stunden mit fast nur Fehlern 4,4 bis 58 (Scheinfahrten auf winzigen Fahrzeugminuten). Diese Gruppen-Stunden
// lernen und zählen in der Selbstprüfung nicht mit (buildRows); das Ist im Verlauf bleibt.
// Nur Gruppen mit mindestens OUTAGE.minMedian Fahrzeugen (Tagesmedian): markiert wird die Stunde jedes Laufs ohne Wert (null) oder mit Einbruch unter
// OUTAGE.drop × Median und die Stunde des ersten Laufs danach. Kleine Gruppen fehlen in einem Lauf auch ohne Ausfall (null = kein Fahrzeug im Ort),
// Stationsflotten und Carsharing zeigen gebuchte Fahrzeuge nicht (Probe 8.11.: 166 Gruppen mit ≥ 8 Stunden bei 50 % des Medians).
import { ZONE } from './pulse-zone.js';

export const OUTAGE = Object.freeze({ drop: 0.1, minMedian: 50 });

const hourFmt = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, hour: '2-digit', hourCycle: 'h23' });
const localHour = (/** @type {number} */ ms) => +hourFmt.format(new Date(ms)) % 24;

/**
 * Ausfallmaske eines Tages: { Gruppe: Bitmaske der Ortsstunden 0–23 } (nur Gruppen mit Ausfall). hist = history/<Tag>.json oder null.
 * @param {{ t?: number[], series?: Record<string, { total?: (number|null)[] }> } | null} hist
 * @returns {Record<string, number>}
 */
export function outageMask(hist, { drop = OUTAGE.drop, minMedian = OUTAGE.minMedian } = {}) {
  const out = /** @type {Record<string, number>} */ ({}), t = Array.isArray(hist?.t) ? hist.t : [];
  if (!t.length || !hist?.series) return out;
  const hr = t.map(localHour);
  for (const [k, s] of Object.entries(hist.series)) {
    const tot = s?.total; if (!Array.isArray(tot)) continue;
    const ok = tot.filter(x => x != null).sort((a, b) => a - b), med = ok.length ? ok[Math.floor(ok.length / 2)] : 0;
    let m = 0, after = false;
    for (let i = 0; i < t.length && i < tot.length; i++) {
      const bad = med >= minMedian && (tot[i] == null || tot[i] < drop * med);
      if (bad || after) m |= 1 << hr[i];
      after = bad;
    }
    if (m) out[k] = m;
  }
  return out;
}

/** Anteil markierter Gruppen-Stunden je Tag (für das Protokoll): { Tag: [Gruppen, Stunden] } */
export function outageSummary(/** @type {Record<string, Record<string, number>>} */ masks) {
  const pop = (/** @type {number} */ x) => { let c = 0; for (; x; x &= x - 1) c++; return c; };
  return Object.fromEntries(Object.entries(masks || {}).map(([d, m]) => [d, [Object.keys(m).length, Object.values(m).reduce((a, x) => a + pop(x), 0)]]));
}

// Fahrt-Spitzen (1.12.2026): Stunden, in denen ein Anbieter in einer Gemeinde ein Vielfaches dessen zählt, was er zur selben Stunde an anderen Tagen
// zählt, ohne dass die anderen Anbieter am Ort mitziehen – Feedfehler (Fahrzeuge verschwinden und tauchen versetzt wieder auf), keine Nachfrage.
// Rückblick 1.–30.11.2026 (events/): Lime Frankfurt 29.11. 2–4 Uhr 2.119 Fahrtbeginne, zur selben Stunde sonst um 20 (andere Anbieter dort ×0,8),
// Lime Wuppertal 24.11. 14 Uhr, Dott Köln 23.11. 12 Uhr, nextbike Berlin 3.11. 12 Uhr (andere ×1,2).
// Bezug ist dieselbe Ortsstunde an den anderen Tagen des Fensters (Median, gleiche Tagart Werktag/Wochenende, sonst alle Tage; mindestens SPIKE.minDays
// Werte): Pendelspitzen (OV-fiets morgens am Bahnhof) sind dort ebenso hoch und zählen nicht. Kandidat: ≥ SPIKE.min Fahrtbeginne, > SPIKE.factor ×
// Bezug (mindestens SPIKE.floor) und > SPIKE.fleet der Fahrzeuge der Stunde. Markiert, wenn andere Anbieter derselben Gemeinde (Bezug ≥ SPIKE.otherMin)
// höchstens SPIKE.otherMax × ihres Bezugs zählen (gemeinsamer Anstieg = Ereignis); ohne andere Anbieter erst ab SPIKE.aloneFactor × Bezug.
// Wie Ausfallstunden: lernen und zählen in der Selbstprüfung nicht mit; das Ist im Verlauf bleibt.
export const SPIKE = Object.freeze({ min: 100, factor: 4, aloneFactor: 8, floor: 10, fleet: 0.2, otherMin: 5, otherMax: 2, minDays: 5 });

const isWeekend = (/** @type {string} */ day) => { const w = new Date(`${day}T12:00:00Z`).getUTCDay(); return w === 0 || w === 6; };
const median = (/** @type {number[]} */ a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/**
 * Fahrt-Spitzen der Tage: { masks: { Tag: { Gruppe: Bitmaske } }, list: [[Tag, Stunde, Gruppe, Fahrtbeginne, Bezug]] }.
 * docs = events/<Tag>.json (groups[Gruppe].start, .vmin je Ortsstunde), mehrere Tage (Bezug aus den übrigen).
 * @param {any[]} docs
 */
export function spikeMasks(docs, o = SPIKE) {
  const masks = /** @type {Record<string, Record<string, number>>} */ ({}), list = /** @type {any[][]} */ ([]);
  const days = (docs || []).filter(d => d?.day && d?.groups), by = /** @type {Map<string, { day: string, s: number[] }[]>} */ (new Map());
  for (const d of days) for (const [k, g] of Object.entries(d.groups)) { const s = /** @type {any} */ (g)?.start; if (Array.isArray(s)) (by.get(k) || by.set(k, []).get(k) || []).push({ day: d.day, s }); }
  /** Bezug: Median derselben Ortsstunde an den anderen Tagen (gleiche Tagart, sonst alle); null bei zu wenig Tagen @param {string} k @param {string} day @param {number} h */
  const base = (k, day, h) => {
    const rows = (by.get(k) || []).filter(r => r.day !== day && Number.isFinite(r.s[h])), we = isWeekend(day), same = rows.filter(r => isWeekend(r.day) === we);
    const use = same.length >= o.minDays ? same : rows; return use.length >= o.minDays ? median(use.map(r => r.s[h])) : null;
  };
  for (const d of days) {
    const G = d.groups, byAgs = /** @type {Record<string, string[]>} */ ({});
    for (const k of Object.keys(G)) (byAgs[k.split('|')[0]] ||= []).push(k);
    for (const [k, g] of Object.entries(G)) {
      const s = /** @type {any} */ (g)?.start, v = /** @type {any} */ (g)?.vmin || []; if (!Array.isArray(s)) continue;
      const [ags, op] = k.split('|');
      for (let h = 0; h < 24; h++) {
        const n = s[h] || 0, veh = (v[h] || 0) / 60; if (n < o.min || !(veh > 0) || n <= o.fleet * veh) continue;
        const b = base(k, d.day, h); if (b == null) continue; const ref = Math.max(b, o.floor); if (n <= o.factor * ref) continue;
        const others = byAgs[ags].filter(q => q.split('|')[1] !== op).map(q => ({ q, b: base(q, d.day, h) })).filter(x => x.b != null && x.b >= o.otherMin);
        const flag = others.length ? Math.max(...others.map(x => (G[x.q]?.start?.[h] || 0) / /** @type {number} */ (x.b))) <= o.otherMax : n > o.aloneFactor * ref;
        if (!flag) continue;
        ((masks[d.day] ||= {})[k]) = (masks[d.day][k] || 0) | (1 << h);
        list.push([d.day, h, k, n, b]);
      }
    }
  }
  return { masks, list };
}
