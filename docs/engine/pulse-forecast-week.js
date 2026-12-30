// Treffsicherheit des Wochenausblicks (2.12.2026, Felix): je Ortstag wird der Ausblick festgehalten (bis WEEK_ACC.freezeHour Ortszeit überschreibt
// jeder Lauf, danach bleibt der Morgenstand) und später gegen die gezählten Fahrtbeginne der vollständigen Tage geprüft – Fehler je Vorlauf
// (+1 = morgen … +7). So sieht man, bis wie weit voraus der Ausblick trägt. Gespeichert in forecast/log.json (week), ausgegeben in latest.week.acc.

// v 2 (6.12.2026): Ausgaben vorher waren gezählt ~10 % zu hoch (countedFactor) und zählen nicht mehr. fleetTol: Tage, an denen die beobachteten
// Fahrzeugstunden um mehr als diesen Faktor von denen abweichen, mit denen der Ausblick rechnete (Datenausfall, Niederlande 5.12.: −70 %), zählen nicht.
// Je Stadt (30.12.2026): für die topCities größten Gemeinden auch deren Ausblick und Fahrzeugstunden; ausgewiesen ab minCity Vergleichen (alle Vorläufe).
export const WEEK_ACC = Object.freeze({ keepDays: 35, windowDays: 28, freezeHour: 10, minHours: 22, leads: 7, v: 2, fleetTol: [0.8, 1.25], topCities: 60, minCity: 5 });

const addDays = (/** @type {string} */ d, /** @type {number} */ k) => new Date(Date.parse(`${d}T12:00:00Z`) + k * 864e5).toISOString().slice(0, 10);

/**
 * Ausblick des Tags festhalten. store: { [Ausgabetag]: { days, DE, ty } }; week: latest.week; hour: Ortsstunde des Laufs.
 * @param {any} store @param {any} week @param {string} today @param {number} hour
 * @param {number[]|null} [vh] @param {Record<string, number[]>|null} [vhAgs] erwartete Fahrzeugstunden je Gemeinde und Tag @param {number} [top]
 */
export function weekRecord(store, week, today, hour, vh = null, vhAgs = null, top = WEEK_ACC.topCities) {
  const s = { ...(store || {}) };
  if (week?.days?.length && Array.isArray(week.DE) && (s[today]?.v !== WEEK_ACC.v || hour < WEEK_ACC.freezeHour)) {
    s[today] = { v: WEEK_ACC.v, days: week.days, DE: week.DE, ty: week.ty || {}, ...(vh ? { vh } : {}) };
    const total = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0);
    const big = vhAgs ? Object.entries(/** @type {Record<string, number[]>} */ (week.ags || {})).filter(([a]) => vhAgs[a]).sort((a, b) => total(b[1]) - total(a[1])).slice(0, top) : [];
    if (big.length) Object.assign(s[today], { ags: Object.fromEntries(big), va: Object.fromEntries(big.map(([a]) => [a, vhAgs[a]])) });
  }
  for (const d of Object.keys(s).sort().slice(0, -WEEK_ACC.keepDays)) delete s[d];
  return s;
}

/** Tagessummen je Gebiet aus actualOfDay (Map Gebiet → 24 Stunden, null = nicht beobachtet); nur Gebiete mit mindestens minHours Stunden; vh = beobachtete Fahrzeugstunden;
 * va = beobachtete Fahrzeugstunden je Gemeinde: nur für diese Gemeinden kommt eine Tagessumme dazu
 * @param {Map<string, (number | null)[]>} hourly @param {number | null} [vh] @param {Record<string, number> | null} [va] */
export function dayTotals(hourly, vh = null, va = null) {
  /** @type {any} */ const out = {};
  for (const [sc, a] of hourly) { if (sc !== 'DE' && !sc.startsWith('ty:') && !(sc.startsWith('ags:') && va?.[sc.slice(4)] != null)) continue; const v = a.filter(x => x != null); if (v.length >= WEEK_ACC.minHours) out[sc] = v.reduce((x, y) => x + /** @type {number} */ (y), 0); }
  if (vh != null && out.DE != null) out.vh = vh;
  if (va) out.va = va;
  return out;
}

/**
 * Fehler je Vorlauf über die Ausgaben der letzten windowDays Tage: actualOf(Tag) → { DE, 'ty:…' } (vollständige Tage) oder null.
 * Rückgabe { since, n, DE: [[Vergleiche, mittlere Abweichung, Verzerrung], … je Vorlauf], ty: { Art: […] }, ags: { AGS: [Vergleiche, Abweichung, Verzerrung] }, skipped: [Tage mit Datenausfall] } oder null ohne Vergleich.
 * Abweichung = |Ausblick − Ist| ÷ Ist (Mittel über die Paare), Verzerrung = (Ausblick − Ist) ÷ Ist (positiv = zu hoch).
 * @param {any} store @param {(day: string) => any} actualOf @param {string} today
 */
export function weekAccuracy(store, actualOf, today) {
  const from = addDays(today, -WEEK_ACC.windowDays), cache = new Map(), act = (/** @type {string} */ d) => (cache.has(d) ? cache.get(d) : (cache.set(d, actualOf(d)), cache.get(d)));
  /** @type {Map<string, {n: number[], ae: number[], e: number[]}>} */ const acc = new Map();
  const put = (/** @type {string} */ sc, /** @type {number} */ k, /** @type {number} */ p, /** @type {number} */ y) => { let a = acc.get(sc); if (!a) acc.set(sc, a = { n: new Array(WEEK_ACC.leads).fill(0), ae: new Array(WEEK_ACC.leads).fill(0), e: new Array(WEEK_ACC.leads).fill(0) }); a.n[k]++; a.ae[k] += Math.abs(p - y) / y; a.e[k] += (p - y) / y; };
  let since = null; const skipped = new Set(), city = /** @type {Map<string, number[]>} */ (new Map());
  for (const [issue, r] of Object.entries(store || {}).sort()) {
    if (issue < from || issue >= today || r.v !== WEEK_ACC.v) continue;
    (r.days || []).forEach((/** @type {string} */ d, /** @type {number} */ k) => {
      if (k >= WEEK_ACC.leads || d >= today) return; const y = act(d); if (!y) return;
      const fq = y.vh > 0 && r.vh?.[k] > 0 ? y.vh / r.vh[k] : null; if (fq != null && (fq < WEEK_ACC.fleetTol[0] || fq > WEEK_ACC.fleetTol[1])) { skipped.add(d); return; }
      if (y.DE > 0 && r.DE?.[k] > 0) { put('DE', k, r.DE[k], y.DE); since ??= issue; }
      for (const [ty, a] of Object.entries(r.ty || {})) if (y[`ty:${ty}`] > 0 && /** @type {any} */ (a)?.[k] > 0) put(`ty:${ty}`, k, /** @type {any} */ (a)[k], y[`ty:${ty}`]);
      for (const [ags, a] of Object.entries(/** @type {Record<string, number[]>} */ (r.ags || {}))) {
        const p = a?.[k], t = y[`ags:${ags}`], f = y.va?.[ags] / r.va?.[ags]?.[k]; if (!(p > 0 && t > 0 && f >= WEEK_ACC.fleetTol[0] && f <= WEEK_ACC.fleetTol[1])) continue;
        const c = city.get(ags) || city.set(ags, [0, 0, 0]).get(ags); /** @type {number[]} */ (c)[0]++; /** @type {number[]} */ (c)[1] += Math.abs(p - t) / t; /** @type {number[]} */ (c)[2] += (p - t) / t;
      }
    });
  }
  if (!acc.has('DE')) return null;
  const rows = (/** @type {{n: number[], ae: number[], e: number[]}} */ a) => a.n.map((n, k) => (n ? [n, +(a.ae[k] / n).toFixed(4), +(a.e[k] / n).toFixed(4)] : [0, null, null]));
  const ty = Object.fromEntries([...acc].filter(([sc]) => sc.startsWith('ty:')).map(([sc, a]) => [sc.slice(3), rows(a)]));
  const ags = Object.fromEntries([...city].filter(([, [n]]) => n >= WEEK_ACC.minCity).map(([a, [n, ae, e]]) => [a, [n, +(ae / n).toFixed(4), +(e / n).toFixed(4)]]));
  return { since, n: /** @type {any} */ (acc.get('DE')).n.reduce((x, y) => x + y, 0), DE: rows(/** @type {any} */ (acc.get('DE'))), ty, ags, skipped: [...skipped].sort() };
}
/** Stadtwerte (ags, va) vom Speicher trennen: sie liegen in forecast/week-cities.json, weil die Seite log.json lädt
 * @param {any} store @returns {{ week: any, cities: any }} */
export function splitCities(store) {
  const week = /** @type {any} */ ({}), cities = /** @type {any} */ ({});
  for (const [day, e] of Object.entries(/** @type {any} */ (store || {}))) { const { ags, va, ...rest } = /** @type {any} */ (e); week[day] = rest; if (ags) cities[day] = { ags, va }; }
  return { week, cities };
}
/** @param {any} week @param {any} cities */
export function joinCities(week, cities) {
  return Object.fromEntries(Object.entries(week || {}).map(([day, e]) => [day, cities?.[day] ? { .../** @type {any} */ (e), ...cities[day] } : e]));
}
