// @ts-check
// Mobility Pulse — Vorwissen aus Deutschland für die Länder (29.11.2026, Felix: „bei Tokio stehen bei den Einflüssen 0 Stunden, 0 Tage, 0 %“).
// Ein neues Land beginnt sonst ohne Langzeitgedächtnis: Wetter und Dunkelheit hätten weder Wirkung noch Erfahrung, das Wettermodell bliebe aus,
// bis das Land selbst genug Temperaturspanne, Regen- und Trockentage gesehen hat. Deshalb übernimmt jedes Land beim ersten Prognose-Lauf das
// Gelernte der deutschen Prognose (forecast/log.json → memory, gleiche Fahrzeugfamilie) für die Wirkungen, die nicht an Deutschland hängen
// (SEED.effects: Temperatur, Regen, Schnee, Wind, Dunkelheit), heruntergewichtet auf SEED.days deutsche Tage. Es liegt getrennt vom eigenen
// Gedächtnis (mem.seed), klingt wie dieses mit MEMORY.halfLifeDays ab und wirkt nur als Prior: eigene Tage überstimmen es nach und nach.
// Umgebungsmerkmale, die es nur in Deutschland gibt (DWD, Autobahn, Streiks, Veranstaltungen …), werden nicht übernommen.
import { EFFECTS, NE, MEMORY, memoryResize, memoryMerge } from './pulse-forecast-model.js';

/** Einflüsse, deren Quelle es nur für Deutschland gibt (DWD, Autobahn, Baustellen, Streiks, Veranstaltungen, Volksfeste, Sport, Vorlesungszeiten) */
export const DE_ONLY_CTX = Object.freeze(['warn', 'road', 'roadC', 'roadJ', 'works', 'strike', 'rail', 'event', 'fest', 'sport', 'semfrei']);
export const SEED = Object.freeze({ v: 1, from: 'DE', days: 3, effects: Object.freeze(['cold', 'warm', 'warm20', 'frost', 'heat', 'snow', 'rain', 'rain1', 'rain4', 'rainPrev', 'wind', 'dark']) });
const gap = (/** @type {string} */ a, /** @type {string} */ b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400e3);
const decay = (/** @type {string} */ at, /** @type {string} */ day) => 2 ** (-Math.max(0, gap(at, day)) / MEMORY.halfLifeDays);
const r6 = (/** @type {number} */ v) => (v === 0 ? 0 : +v.toPrecision(6));

/**
 * Vorwissen aus dem Gedächtnis der deutschen Prognose (kompakt wie in log.json): Fenstertage ins Gedächtnis gefaltet, auf SEED.effects beschränkt,
 * auf SEED.days Tage skaliert. Rückgabe { v, from, at, deDays, days, P, h, n, dk } oder null (kein deutsches Gedächtnis).
 * @param {any} deMem @param {string} day
 */
export function seedFrom(deMem, day) {
  if (!deMem?.v || (!deMem.old && !Object.keys(deMem.days || {}).length)) return null;
  const m = memoryResize({ v: deMem.v, ...(deMem.names ? { names: deMem.names } : {}), upto: deMem.upto, old: deMem.old ? { ...deMem.old } : null, days: { ...(deMem.days || {}) }, wxDays: {} });
  memoryMerge(m, '9999-12-31');
  const o = m.old; if (!o || !(o.days > 0)) return null;
  const f = decay(o.at, day), deDays = o.days * f, s = Math.min(1, SEED.days / deDays), w = f * s;
  const keep = new Set(SEED.effects.map(e => EFFECTS.indexOf(e)).filter(i => i >= 0)), P = new Array(NE * NE).fill(0), h = new Array(NE).fill(0), n = new Array(NE).fill(0), dk = new Array(NE).fill(0);
  for (const i of keep) { h[i] = r6(o.h[i] * w); n[i] = r6(o.n[i] * w); dk[i] = r6(o.dk[i] * w); for (const j of keep) P[i * NE + j] = r6(o.P[i * NE + j] * w); }
  return { v: SEED.v, from: SEED.from, at: day, deDays: r6(deDays), days: r6(deDays * s), P, h, n, dk };
}

/** Vorwissen zum Tag day in Präzision Pm und Vektor h addieren (an Ort und Stelle); Rückgabe: Tage (abgeklungen), 0 ohne Vorwissen */
export function addSeed(/** @type {any} */ seed, /** @type {string} */ day, /** @type {number[]} */ Pm, /** @type {number[]} */ h) {
  if (!(seed?.days > 0) || seed.P?.length !== NE * NE) return 0;
  const f = decay(seed.at, day);
  for (let i = 0; i < NE * NE; i++) Pm[i] += (seed.P[i] || 0) * f;
  for (let i = 0; i < NE; i++) h[i] += (seed.h[i] || 0) * f;
  return seed.days * f;
}

/** Für die Anzeige je Wirkung: übernommene Gemeinde-Stunden und Tage (abgeklungen), null ohne Vorwissen */
export function seedShare(/** @type {any} */ seed, /** @type {string} */ day, /** @type {number} */ i) {
  if (!(seed?.days > 0) || !(seed.n?.[i] > 0)) return null;
  const f = decay(seed.at, day);
  return { n: Math.round(seed.n[i] * f), days: +(seed.dk[i] * f).toFixed(1) };
}
