// @ts-check
// Mobility Pulse — Lauf-Ketten (8.12.2026): Sammler und Wächter halten sich mit workflow_dispatch am Leben. Zwei Fehlerbilder rissen beide Ketten ab:
// (1) ein angestoßener Lauf endet erst nach Minuten mit „startup_failure“ (die Prüfung nach 60 s sah ihn noch „queued“ = ok), (2) ein Lauf bleibt
// ohne Job „queued“ (7.12. 20:20 Uhr Wächter, bis heute) und zählt als „aktiv“ – niemand stößt neu an. Ausfall 7.12. 20:17 bis 8.12. 0:50 Uhr.
// Darum: angestoßen heißt erst gestartet, wenn der Lauf „in_progress“ oder fertig ohne Fehlstart ist; „queued“ länger als queuedMaxMin = hängt
// (abbrechen, neu anstoßen); und jede Kette prüft am Ende auch die andere (Sammler → Wächter, Wächter → Sammler). Reine Entscheidungen hier,
// die Aufrufe der GitHub-API in scripts/kette.mjs.

export const KETTE = Object.freeze({ queuedMaxMin: 10, pollS: 20, startWaitS: 360, tries: 8, partnerStaleMin: { 'waechter.yml': 40, 'collect.yml': 50 },
  /** Nebenläufe, die der Sammler nach jedem Lauf anstößt, wenn keiner läuft und der letzte so viele Minuten her ist (28.12.2026: GitHub startete „ÖPNV live“ über den
   *  Zeitplan nur alle 4 bis 7 Stunden statt zweimal je Stunde) */
  neben: Object.freeze({ 'energie.yml': 20, 'oepnv-live.yml': 28 }) });

/** @typedef {{ id: number, status: string, conclusion: string|null, created_at: string, run_started_at?: string|null, updated_at?: string }} Run */

/**
 * Lage einer Kette aus ihrer Laufliste (neueste zuerst, wie die REST-API sie liefert). self = eigene Run-ID (nur neuere zählen als „andere“).
 * Rückgabe { active: laufend oder frisch wartend (neuer als self), stuck: Läufe, die länger als queuedMaxMin warten, lastCreated (ms), lastOk (ms) }.
 * @param {Run[]} runs @param {{ now: number, self?: number, queuedMaxMin?: number }} o
 */
export function chainState(runs, { now, self = 0, queuedMaxMin = KETTE.queuedMaxMin }) {
  const out = { active: /** @type {Run[]} */ ([]), stuck: /** @type {Run[]} */ ([]), lastCreated: 0, lastOk: 0 };
  for (const r of runs || []) {
    const c = Date.parse(r.created_at); if (c > out.lastCreated) out.lastCreated = c;
    if (r.conclusion === 'success') out.lastOk = Math.max(out.lastOk, Date.parse(r.updated_at || r.created_at));
    if (r.id <= self || r.status === 'completed') continue;
    const waiting = ['queued', 'waiting', 'pending', 'requested'].includes(r.status) && !r.run_started_at;
    if (waiting && now - c > queuedMaxMin * 60e3) out.stuck.push(r); else out.active.push(r);
  }
  return out;
}
/**
 * Ist ein angestoßener Lauf gestartet? newest = neuester Lauf mit ID > self und erstellt ab t0 (oder null). 'ok' | 'fehlstart' | 'wartet' | 'keiner' | 'haengt'
 * @param {Run|null} newest @param {{ now: number, t0: number, startWaitS?: number }} o
 */
export function startState(newest, { now, t0, startWaitS = KETTE.startWaitS }) {
  if (!newest) return now - t0 > 90e3 ? 'keiner' : 'wartet';
  if (newest.conclusion === 'startup_failure') return 'fehlstart';
  if (newest.status === 'in_progress' || newest.run_started_at || (newest.status === 'completed' && newest.conclusion !== 'startup_failure')) return 'ok';
  return now - Date.parse(newest.created_at) > startWaitS * 1000 ? 'haengt' : 'wartet';
}
/**
 * Braucht die Partnerkette einen Anstoß? Ja, wenn kein Lauf aktiv ist und der letzte vor mehr als staleMin Minuten erstellt wurde, oder nur
 * hängende Läufe da sind. Rückgabe { kick, cancel: hängende IDs, why }.
 * @param {Run[]} runs @param {{ now: number, staleMin: number, queuedMaxMin?: number }} o
 */
export function partnerNeeds(runs, { now, staleMin, queuedMaxMin = KETTE.queuedMaxMin }) {
  const s = chainState(runs, { now, queuedMaxMin });
  if (s.active.length) return { kick: false, cancel: s.stuck.map(r => r.id), why: 'aktiv' };
  if (s.stuck.length) return { kick: true, cancel: s.stuck.map(r => r.id), why: `hängt (${s.stuck.length} wartend über ${queuedMaxMin} Min.)` };
  if (!s.lastCreated || now - s.lastCreated > staleMin * 60e3) return { kick: true, cancel: [], why: `kein Lauf seit ${Math.round((now - s.lastCreated) / 60e3)} Min.` };
  return { kick: false, cancel: [], why: 'zuletzt vor kurzem' };
}
/**
 * Takt des Sammlers aus den Eingaben (wie bisher im Workflow): takt Minuten (≥ 5, Vorgabe 20) bis einschließlich takt_bis (Ortsdatum), danach 20.
 * Rückgabe { takt, bis, waitS } – waitS: so lange wartet der Lauf vor dem Anstoß (Takt − 5 Min. Laufzeit, mindestens 30 s).
 * @param {string|undefined} taktIn @param {string|undefined} bisIn @param {string} today
 */
export function taktOf(taktIn, bisIn, today) {
  let takt = /^\d+$/.test(String(taktIn || '')) ? +String(taktIn) : 20, bis = /^\d{4}-\d{2}-\d{2}$/.test(String(bisIn || '')) ? String(bisIn) : '';
  if (bis && today > bis) { takt = 20; bis = ''; }
  if (!bis) takt = 20;
  if (takt < 5) takt = 5;
  return { takt, bis, waitS: Math.max(30, takt * 60 - 300) };
}

/**
 * Pausen des Sammlers (8.12.2026, Status-Seite): Abstände zwischen Laufbeginnen über gapMin Minuten, je Pause die Minuten über dem üblichen
 * Takt (normalMin) – „ohne Lauf“. Rückgabe [{ from, to, min }] (ms; from = voriger Lauf + normalMin).
 * @param {number[]} ats Laufbeginne (ms, beliebige Reihenfolge) @param {{ normalMin?: number, gapMin?: number }} [o]
 */
export function runPauses(ats, { normalMin = 20, gapMin = 30 } = {}) {
  const a = [...ats].filter(Number.isFinite).sort((x, y) => x - y), out = [];
  for (let i = 1; i < a.length; i++) { const g = a[i] - a[i - 1]; if (g > gapMin * 60e3) out.push({ from: a[i - 1] + normalMin * 60e3, to: a[i], min: Math.round((g - normalMin * 60e3) / 60e3) }); }
  return out;
}
/**
 * Pausenminuten je Ortstag (Pausen über Mitternacht anteilig). dayOf(ms) → 'YYYY-MM-DD', dayStart(Tag) → ms.
 * @param {{ from: number, to: number }[]} pauses @param {string[]} days @param {(t: number) => string} dayOf @param {(d: string) => number} dayStart
 */
export function pauseMinutesByDay(pauses, days, dayOf, dayStart) {
  const out = Object.fromEntries(days.map(d => [d, 0]));
  for (const p of pauses) for (const d of days) { const a = dayStart(d), b = a + 864e5, x = Math.max(a, p.from), y = Math.min(b, p.to); if (y > x) out[d] += (y - x) / 60e3; }
  for (const d of days) out[d] = Math.round(out[d]);
  return out;
}
/**
 * Sammler-Pausen je Ortstag und -stunde (8.12.2026, forecast latest.pauses): Minuten ohne Lauf je Stunde (minutengenau, Sommerzeit-fest über dayOf/hourOf),
 * Stunde markiert ab minMin Minuten. Rückgabe [{ day, mask (Bit h = Ortsstunde h), min (Pausenminuten des Tages) }] aufsteigend, nur Tage mit Pause.
 * @param {{ from: number, to: number }[]} pauses @param {{ dayOf: (t: number) => string, hourOf: (t: number) => number, minMin?: number, from?: number }} o
 */
export function pauseHours(pauses, { dayOf, hourOf, minMin = 30, from = -Infinity }) {
  const by = new Map(), days = new Map();
  for (const p of pauses || []) for (let t = Math.max(p.from, from); t < p.to; t += 60e3) { const k = `${dayOf(t)}|${hourOf(t)}`; by.set(k, (by.get(k) || 0) + 1); }
  for (const [k, m] of by) { const [d, h] = k.split('|'); let o = days.get(d); if (!o) days.set(d, o = { day: d, mask: 0, min: 0 }); o.min += m; if (m >= minMin) o.mask |= 1 << +h; }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}
/**
 * Lieferlücken ohne die Stunden einer Sammler-Pause (8.12.2026): fehlen Fahrzeuge, weil der Sammler nicht lief, ist es kein Ausfall des Anbieters
 * (sonst Alarm „Lieferlücke“ für alle Anbieter überall). gaps = forecast latest.dataGaps, pauses = pauseHours(...).
 * @param {any[]|null|undefined} gaps @param {{ day: string, mask: number }[]|null|undefined} pauses
 */
export function withoutPauses(gaps, pauses) {
  const pm = new Map((pauses || []).map(p => [p.day, p.mask]));
  return (gaps || []).map(g => (pm.has(g.day) ? { ...g, mask: g.mask & ~(pm.get(g.day) || 0) } : g)).filter(g => g.mask);
}
