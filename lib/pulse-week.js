// @ts-check
// Wochenblick je Gemeinde (24.12.2026, history/week.json): E-Scooter je Tag, Standzeiten über 72 h je Tag und der Vergleich mit gestern zur
// gleichen Uhrzeit. Klein gehalten, damit „Meine Stadt“ auf dem Handy keine große Verlaufsdatei laden muss. Nur gleiche Anbieter werden verglichen:
// fällt an einem Tag ein Feed aus, bleibt der Tag leer, statt wie ein Rückgang auszusehen.

export const WEEK_DAYS = 8;
/** Vergleich „gestern zur gleichen Uhrzeit“: so weit darf der Lauf von gestern danebenliegen */
const NEAR_MS = 60 * 60e3;
/** älter: die Zeile „Seit gestern“ entfällt */
const STALE_MS = 3 * 3600e3;
/** nur Reihen einer Gemeinde; „DE||scooter“ (Deutschland gesamt) bleibt draußen */
const isScooter = (/** @type {string} */ key) => /^\d{8}\|.*\|scooter$/.test(key);
const agsOf = (/** @type {string} */ key) => key.slice(0, key.indexOf('|'));

/**
 * E-Scooter-Bestand je Gemeinde und Tag aus history/daily.json: nur Anbieter, die an mindestens der Hälfte der Tage liefern; fehlt einer von
 * ihnen an einem Tag (oder liegt der Tag vor seiner Bruchmarke), ist der Tag nicht vergleichbar (null).
 * @param {any} daily @returns {{ days: string[], ags: Record<string, (number|null)[]> }}
 */
export function fleetDays(daily) {
  const days = (daily?.days || []).slice(-WEEK_DAYS), ti = (daily?.fields || []).indexOf('total');
  /** @type {Map<string, (number|null)[][]>} */ const by = new Map();
  for (const [key, byDay] of Object.entries(daily?.series || {})) {
    if (!isScooter(key)) continue;
    const bd = daily.breaks?.[key];
    const xs = days.map((/** @type {string} */ d) => (bd && d < bd ? null : byDay[d]?.[ti] ?? null));
    const raw = days.filter((/** @type {string} */ d) => byDay[d]?.[ti] != null).length;
    if (raw * 2 < days.length) continue;
    const a = agsOf(key); if (!by.has(a)) by.set(a, []); by.get(a)?.push(xs);
  }
  return { days, ags: Object.fromEntries([...by].map(([a, rows]) => [a, days.map((/** @type {string} */ _, /** @type {number} */ i) => (rows.every(r => r[i] != null) ? Math.round(rows.reduce((s, r) => s + /** @type {number} */ (r[i]), 0)) : null))])) };
}

/**
 * Jetzt gegen gestern zur gleichen Uhrzeit (history/<Tag>.json): nur Reihen mit Wert an beiden Zeitpunkten.
 * @param {any} today @param {any} yesterday @param {number} now @param {Record<string, string>} [breaks] @returns {Record<string, [number, number]>}
 */
export function sameTime(today, yesterday, now, breaks = {}) {
  const i = (today?.t?.length || 0) - 1, want = now - 864e5;
  let j = -1;
  for (let k = 0; k < (yesterday?.t?.length || 0); k++) if (Math.abs(yesterday.t[k] - want) <= NEAR_MS && (j < 0 || Math.abs(yesterday.t[k] - want) < Math.abs(yesterday.t[j] - want))) j = k;
  /** @type {Record<string, [number, number]>} */ const out = {};
  if (i < 0 || j < 0) return out;
  for (const [key, ser] of Object.entries(today.series || {})) {
    if (!isScooter(key) || (breaks[key] && breaks[key] > yesterday.day)) continue;
    const a = /** @type {any} */ (ser).total?.[i], b = yesterday.series?.[key]?.total?.[j];
    if (a == null || b == null) continue;
    const s = (out[agsOf(key)] ||= [0, 0]); s[0] += a; s[1] += b;
  }
  return out;
}

/** Fahrzeuge je Gemeinde aus idle.json: [über 72 h, alle] @param {any} idle @returns {Record<string, [number, number]>} */
export function idleCounts(idle) {
  /** @type {Record<string, [number, number]>} */ const out = {};
  for (const [key, v] of Object.entries(idle?.groups || {})) {
    if (!/^\d{8}\|/.test(key)) continue;
    const s = (out[agsOf(key)] ||= [0, 0]); s[0] += /** @type {number[]} */ (v)[5] || 0; s[1] += /** @type {number[]} */ (v)[/** @type {number[]} */ (v).length - 1] || 0;
  }
  return out;
}

/**
 * history/week.json fortschreiben: die Bestandsreihe entsteht jedes Mal neu aus daily.json, die Standzeiten früherer Tage kommen aus dem
 * vorigen Stand (idle.json kennt nur jetzt), heute steht der Stand dieses Laufs.
 * @param {{ prev?: any, daily: any, idle: any, today?: any, yesterday?: any, now: number }} o
 */
export function weekDoc({ prev = null, daily, idle, today = null, yesterday = null, now }) {
  const F = fleetDays(daily), days = F.days, last = days.length - 1, I = idleCounts(idle), S = sameTime(today, yesterday, now, daily?.breaks || {});
  const old = new Map((prev?.days || []).map((/** @type {string} */ d, /** @type {number} */ i) => [d, i]));
  /** @type {Record<string, any>} */ const ags = {};
  for (const a of new Set([...Object.keys(F.ags), ...Object.keys(I)])) {
    const p = prev?.ags?.[a];
    const series = (/** @type {'w'|'a'} */ f, /** @type {number} */ x) => days.map((/** @type {string} */ d, /** @type {number} */ i) => (i === last ? (I[a] ? I[a][x] : null) : old.has(d) ? p?.[f]?.[/** @type {number} */ (old.get(d))] ?? null : null));
    ags[a] = { n: F.ags[a] || days.map(() => null), w: series('w', 0), a: series('a', 1), ...(S[a] ? { s: S[a] } : {}) };
  }
  return { at: now, days, ags };
}

/**
 * Was sich seit gestern geändert hat (Zeile „Seit gestern“): kleine Schwankungen zählen als unverändert (0), ohne Vergleich null.
 * @param {{ week: any, alarms: any, ags: string, now: number }} o @returns {{ fleet: number|null, idle: number|null, alarms: number }|null}
 */
export function sinceParts({ week, alarms, ags, now }) {
  const e = week?.ags?.[ags];
  if (!e || now - week.at > STALE_MS) return null;
  let fleet = null, idle = null;
  if (e.s) { const d = e.s[0] - e.s[1]; fleet = Math.abs(d) >= Math.max(5, Math.ceil(0.01 * e.s[1])) ? d : 0; }
  const w = e.w?.at(-1), v = e.w?.at(-2);
  if (w != null && v != null) idle = Math.abs(w - v) >= 3 ? w - v : 0;
  return { fleet, idle, alarms: (alarms?.items || []).filter((/** @type {any} */ x) => x.ags === ags && x.at >= now - 864e5 && x.at <= now).length };
}
