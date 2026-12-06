// Treffsicherheit des Wochenausblicks (2.12.2026, Felix): je Ortstag wird der Ausblick festgehalten (bis WEEK_ACC.freezeHour Ortszeit überschreibt
// jeder Lauf, danach bleibt der Morgenstand) und später gegen die gezählten Fahrtbeginne der vollständigen Tage geprüft – Fehler je Vorlauf
// (+1 = morgen … +7). So sieht man, bis wie weit voraus der Ausblick trägt. Gespeichert in forecast/log.json (week), ausgegeben in latest.week.acc.

// v 2 (6.12.2026): Ausgaben vorher waren gezählt ~10 % zu hoch (countedFactor) und zählen nicht mehr. fleetTol: Tage, an denen die beobachteten
// Fahrzeugstunden um mehr als diesen Faktor von denen abweichen, mit denen der Ausblick rechnete (Datenausfall, Niederlande 5.12.: −70 %), zählen nicht.
export const WEEK_ACC = Object.freeze({ keepDays: 35, windowDays: 28, freezeHour: 10, minHours: 22, leads: 7, v: 2, fleetTol: [0.8, 1.25] });

const addDays = (/** @type {string} */ d, /** @type {number} */ k) => new Date(Date.parse(`${d}T12:00:00Z`) + k * 864e5).toISOString().slice(0, 10);

/**
 * Ausblick des Tags festhalten. store: { [Ausgabetag]: { days, DE, ty } }; week: latest.week; hour: Ortsstunde des Laufs.
 * @param {any} store @param {any} week @param {string} today @param {number} hour
 */
export function weekRecord(store, week, today, hour, vh = null) {
  const s = { ...(store || {}) };
  if (week?.days?.length && Array.isArray(week.DE) && (s[today]?.v !== WEEK_ACC.v || hour < WEEK_ACC.freezeHour)) s[today] = { v: WEEK_ACC.v, days: week.days, DE: week.DE, ty: week.ty || {}, ...(vh ? { vh } : {}) };
  for (const d of Object.keys(s).sort().slice(0, -WEEK_ACC.keepDays)) delete s[d];
  return s;
}

/** Tagessummen je Gebiet aus actualOfDay (Map Gebiet → 24 Stunden, null = nicht beobachtet); nur Gebiete mit mindestens minHours Stunden; vh = beobachtete Fahrzeugstunden */
export function dayTotals(/** @type {Map<string, (number | null)[]>} */ hourly, /** @type {number | null} */ vh = null) {
  /** @type {Record<string, number>} */ const out = {};
  for (const [sc, a] of hourly) { if (sc !== 'DE' && !sc.startsWith('ty:')) continue; const v = a.filter(x => x != null); if (v.length >= WEEK_ACC.minHours) out[sc] = v.reduce((x, y) => x + /** @type {number} */ (y), 0); }
  if (vh != null && out.DE != null) out.vh = vh;
  return out;
}

/**
 * Fehler je Vorlauf über die Ausgaben der letzten windowDays Tage: actualOf(Tag) → { DE, 'ty:…' } (vollständige Tage) oder null.
 * Rückgabe { since, n, DE: [[Vergleiche, mittlere Abweichung, Verzerrung], … je Vorlauf], ty: { Art: […] }, skipped: [Tage mit Datenausfall] } oder null ohne Vergleich.
 * Abweichung = |Ausblick − Ist| ÷ Ist (Mittel über die Paare), Verzerrung = (Ausblick − Ist) ÷ Ist (positiv = zu hoch).
 * @param {any} store @param {(day: string) => Record<string, number> | null} actualOf @param {string} today
 */
export function weekAccuracy(store, actualOf, today) {
  const from = addDays(today, -WEEK_ACC.windowDays), cache = new Map(), act = (/** @type {string} */ d) => (cache.has(d) ? cache.get(d) : (cache.set(d, actualOf(d)), cache.get(d)));
  /** @type {Map<string, {n: number[], ae: number[], e: number[]}>} */ const acc = new Map();
  const put = (/** @type {string} */ sc, /** @type {number} */ k, /** @type {number} */ p, /** @type {number} */ y) => { let a = acc.get(sc); if (!a) acc.set(sc, a = { n: new Array(WEEK_ACC.leads).fill(0), ae: new Array(WEEK_ACC.leads).fill(0), e: new Array(WEEK_ACC.leads).fill(0) }); a.n[k]++; a.ae[k] += Math.abs(p - y) / y; a.e[k] += (p - y) / y; };
  let since = null; const skipped = new Set();
  for (const [issue, r] of Object.entries(store || {}).sort()) {
    if (issue < from || issue >= today || r.v !== WEEK_ACC.v) continue;
    (r.days || []).forEach((/** @type {string} */ d, /** @type {number} */ k) => {
      if (k >= WEEK_ACC.leads || d >= today) return; const y = act(d); if (!y) return;
      const fq = y.vh > 0 && r.vh?.[k] > 0 ? y.vh / r.vh[k] : null; if (fq != null && (fq < WEEK_ACC.fleetTol[0] || fq > WEEK_ACC.fleetTol[1])) { skipped.add(d); return; }
      if (y.DE > 0 && r.DE?.[k] > 0) { put('DE', k, r.DE[k], y.DE); since ??= issue; }
      for (const [ty, a] of Object.entries(r.ty || {})) if (y[`ty:${ty}`] > 0 && /** @type {any} */ (a)?.[k] > 0) put(`ty:${ty}`, k, /** @type {any} */ (a)[k], y[`ty:${ty}`]);
    });
  }
  if (!acc.has('DE')) return null;
  const rows = (/** @type {{n: number[], ae: number[], e: number[]}} */ a) => a.n.map((n, k) => (n ? [n, +(a.ae[k] / n).toFixed(4), +(a.e[k] / n).toFixed(4)] : [0, null, null]));
  const ty = Object.fromEntries([...acc].filter(([sc]) => sc.startsWith('ty:')).map(([sc, a]) => [sc.slice(3), rows(a)]));
  return { since, n: /** @type {any} */ (acc.get('DE')).n.reduce((x, y) => x + y, 0), DE: rows(/** @type {any} */ (acc.get('DE'))), ty, skipped: [...skipped].sort() };
}
