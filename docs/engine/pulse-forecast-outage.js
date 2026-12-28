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

// Datenausfälle zum Anzeigen (6.12.2026): je Tag, Gebiet (Land bzw. Gemeinde) und Anbieter die Stunden, in denen die Fahrzeugminuten unter
// GAPS.drop × dem Median derselben Stunde der GAPS.refDays Tage davor liegen (nur beobachtete Stunden, Bezug ≥ GAPS.minVeh Fahrzeuge). Fängt auch
// ganztägige Ausfälle (NS OV-fiets 5.12.2026: Feed den ganzen Tag im Fehler, ~7.100 Räder), die outageMask nicht sieht (kein Wert = kein Median).
// Kurven und Treffsicherheit zeigen sie grau an; eine Rücknahme der Flotte sieht bis zur Anpassung des Bezugs genauso aus („Ausfall oder Rückzug“).
export const GAPS = Object.freeze({ days: 8, refDays: 7, minRef: 3, minVeh: 20, drop: 0.5, minVh: 20, minVhLand: 50, max: 300, maxRun: 10 });
/**
 * Bezug sind die Tage davor mit ausgefallenen Stunden durch den Bezug ersetzt (höchstens GAPS.maxRun Tage in Folge): sonst sinkt der Median nach
 * vier Ausfalltagen auf null und ein anhaltender Ausfall verschwindet (RegioRad Stuttgart seit 2.12.2026: 195 Stationen, 0 Räder); nach
 * maxRun Tagen gilt der neue Stand als Rückzug.
 * @param {{ day: string, obsP?: number[], hourMin?: number[], groups?: Record<string, { vmin?: number[] }> }[]} days events/<Tag>.json-Dokumente
 * @returns {{ day: string, scope: string, op: string, mask: number, vh: number, share: number }[]} scope 'DE' = ganzes Land, sonst Gemeinde
 */
// present (8.12.2026): Fahrzeuge je 'AGS|Anbieter' und 'DE|Anbieter' im letzten Lauf (latest.json, gesamt). Am laufenden Tag fehlen im veröffentlichten
// Tagesstand Gruppen, die noch keine Fahrt hatten (früh am Morgen die meisten kleinen) – ohne Abgleich galten sie als „100 % fehlen“ (8.12. 5 Uhr:
// 184 Fehlalarme „liefert kaum Fahrzeuge“). Zeigt der letzte Lauf mindestens drop × Bezug Fahrzeuge, ist es heute keine Lücke.
export function dataGaps(days, { today, gate = 50, present = null } = /** @type {any} */ ({})) {
  const sorted = [...(days || [])].filter(d => d?.day && (!today || d.day <= today)).sort((a, b) => a.day.localeCompare(b.day));
  const agg = (/** @type {any} */ d) => {
    const m = new Map();
    // vminSmall (seit 8.12.2026): Bestand der Kleinstgruppen im Zwischenstand des laufenden Tags
    for (const [k, g] of /** @type {[string, any][]} */ ([...Object.entries(d.groups || {}), ...Object.entries(d.vminSmall || {}).map(([k2, v]) => [k2, { vmin: v }])])) {
      const v = /** @type {any} */ (g)?.vmin; if (!Array.isArray(v)) continue; const p = k.split('|'), ags = p[0], op = p[1];
      for (const sc of [`DE|${op}`, `${ags}|${op}`]) { let a = m.get(sc); if (!a) m.set(sc, a = new Array(24).fill(0)); for (let h = 0; h < 24; h++) a[h] += +v[h] || 0; }
    }
    return m;
  };
  const med = (/** @type {number[]} */ a) => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : 0; };
  /** @type {{ day: string, scope: string, op: string, mask: number, vh: number, share: number }[]} */
  const out = [];
  /** @type {Map<string, number[]>[]} */ const adj = []; const run = new Map();
  sorted.forEach((d, i) => {
    const V = agg(d), A = new Map([...V].map(([k, a]) => [k, a.slice()])), prev = adj.slice(Math.max(0, i - GAPS.refDays), i);
    if (prev.length >= GAPS.minRef) {
      const keys = new Set(prev.flatMap(m => [...m.keys()]));
      for (const sc of keys) {
        let mask = 0, miss = 0, ref = 0; const rs = new Array(24).fill(0);
        for (let h = 0; h < 24; h++) {
          if (!((d.obsP?.[h] ?? d.hourMin?.[h] ?? 0) >= gate)) continue; // beobachtete Minuten (obsP; hourMin steht auch für kommende Stunden auf 60)
          const r = med(prev.map(m => m.get(sc)?.[h] ?? 0)); if (r < GAPS.minVeh * 60) continue;
          const v = V.get(sc)?.[h] ?? 0; if (v < GAPS.drop * r) { mask |= 1 << h; miss += (r - v) / 60; ref += r / 60; rs[h] = r; }
        }
        if (mask && present && d.day === today) { const flagged = rs.filter(x => x > 0); if ((present.get(sc) ?? 0) * 60 >= GAPS.drop * med(flagged)) mask = 0; }
        if (!mask) { run.set(sc, 0); continue; }
        const n = (run.get(sc) || 0) + 1; run.set(sc, n);
        if (n <= GAPS.maxRun) { let a = A.get(sc); if (!a) A.set(sc, a = new Array(24).fill(0)); for (let h = 0; h < 24; h++) if ((mask >> h) & 1) a[h] = rs[h]; }
        const land = sc.startsWith('DE|');
        if (i >= sorted.length - GAPS.days && n <= GAPS.maxRun && miss >= (land ? GAPS.minVhLand : GAPS.minVh)) out.push({ day: d.day, scope: land ? 'DE' : sc.slice(0, sc.indexOf('|')), op: sc.slice(sc.indexOf('|') + 1), mask, vh: Math.round(miss), share: +(miss / ref).toFixed(2) });
      }
    }
    adj.push(A);
  });
  return out.sort((a, b) => b.vh - a.vh).slice(0, GAPS.max).sort((a, b) => a.day.localeCompare(b.day) || b.vh - a.vh);
}

// Messlöcher (28.12.2026): Stunden, in denen ein Anbieter bundesweit fast keine Fahrtbeginne zählt, die Stunden davor und danach aber schon – Pause des
// Sammlers oder viele Feeds zugleich ohne Antwort (15.12. 13–14 Uhr: 1.446 statt rund 17.000, 25.12. 18 Uhr: 272 statt 2.600). Die Stunde gilt dem Lauf
// nach als beobachtet, das Modell lernte daraus „hier fährt niemand“ und bekam sie als Fehler angerechnet. Bezug ist der übliche Anteil der Stunde an
// ihren Nachbarn (Median der anderen Tage gleicher Tagart, mindestens HOLE.minDays), darum zählen Morgensprung und ruhige Tage nicht als Loch.
// Rückblick 25.11.–22.12.2026: 30 von 28 × 24 Stunden; an den betroffenen Tagen 3 bis 10 Punkte weniger Abweichung (15.12.: 23,1 → 12,5 %).
// Wie Ausfallstunden: lernen und zählen in der Selbstprüfung nicht mit; das Ist im Verlauf bleibt.
// Zählen alle Anbieter zusammen in einer Stunde weniger als HOLE.all × Erwartung, gilt die Stunde für alle Gruppen als Loch, auch für kleine Anbieter unter
// HOLE.min und für halbe Löcher (4.12. 9 Uhr: 51 %, 17.12. 11 Uhr: kleine Anbieter 7 %). Nur 5 bis 22 Uhr und nicht an Silvester und Neujahr: nachts
// und um Mitternacht des 31.12. sind solche Sprünge echt.
export const HOLE = Object.freeze({ factor: 0.55, min: 80, minDays: 5, minNeighbor: 5, all: 0.65, allFrom: 5, allTo: 22 });
/**
 * Messlöcher der Tage: { masks: { Tag: { Gruppe: Bitmaske } }, list: [[Tag, Stunde, Anbieter, gezählt, erwartet]] }.
 * @param {any[]} docs events/<Tag>.json
 */
export function holeMasks(docs, o = HOLE) {
  const by = /** @type {Record<string, Record<string, number[]>>} */ ({}), masks = /** @type {Record<string, Record<string, number>>} */ ({}), list = /** @type {any[][]} */ ([]);
  const days = (docs || []).filter(d => d?.day && d?.groups);
  for (const d of days) for (const [k, g] of Object.entries(d.groups)) { const s = /** @type {any} */ (g)?.startP ?? /** @type {any} */ (g)?.start; if (!Array.isArray(s)) continue; const op = k.split('|')[1], a = ((by[op] ||= {})[d.day] ||= new Array(24).fill(0)); for (let h = 0; h < 24; h++) a[h] += s[h] || 0; }
  const bad = /** @type {Record<string, Record<string, number>>} */ ({});
  const all = /** @type {Record<string, number[]>} */ ({}); for (const D of Object.values(by)) for (const [day, s] of Object.entries(D)) { const a = (all[day] ||= new Array(24).fill(0)); s.forEach((x, h) => { a[h] += x; }); }
  for (const [op, D] of /** @type {[string, Record<string, number[]>][]} */ ([...Object.entries(by), ['*', all]])) for (const [day, s] of Object.entries(D)) {
    if (op === '*' && /-(12-31|01-01)$/.test(day)) continue;
    const we = isWeekend(day), ref = Object.entries(D).filter(([d]) => d !== day && isWeekend(d) === we).map(x => x[1]);
    for (let h = 0; h < 24; h++) {
      const nb = [h - 1, h + 1].filter(x => x >= 0 && x < 24), mean = (/** @type {number[]} */ a) => nb.reduce((t, x) => t + a[x], 0) / nb.length;
      const r = ref.filter(a => mean(a) > o.minNeighbor).map(a => a[h] / mean(a)); if (r.length < o.minDays) continue;
      // der höhere Nachbar zählt mit 80 %: bei zwei Lochstunden in Folge ist der andere Nachbar selbst leer
      const want = median(r) * Math.max(mean(s), 0.8 * Math.max(...nb.map(x => s[x])));
      if (want < o.min || s[h] >= (op === '*' ? o.all : o.factor) * want || (op === '*' && (h < o.allFrom || h >= o.allTo))) continue;
      (bad[day] ||= {})[op] = (bad[day][op] || 0) | (1 << h); list.push([day, h, op, Math.round(s[h]), Math.round(want)]);
    }
  }
  for (const d of days) { const b = bad[d.day]; if (b) for (const k of Object.keys(d.groups)) { const m = (b[k.split('|')[1]] || 0) | (b['*'] || 0); if (m) (masks[d.day] ||= {})[k] = m; } }
  return { masks, list };
}
