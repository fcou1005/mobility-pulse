// @ts-check
// Mobility Pulse — Standzeit-Prognose je Fahrzeug (11.12.2026, S-2 der Arbeitsliste): „Steht dieses Fahrzeug in 4 bzw. 12 Stunden noch hier?“
// Rate je Zelle und Tageszeit-Band aus den Zelldateien der Disposition (ops-input/<AGS>.json, 7 Tage): Fahrtbeginne ÷ Fahrzeugstunden
// (mittlere Fahrzeuge im Band × Bandstunden), zum Mittel der Gemeinde gezogen (k Fahrzeugstunden). Chance auf eine Ausleihe in H Stunden ab jetzt:
// 1 − exp(−f × Σ Rate je Stunde), f = gelernter Faktor je Standzeit-Klasse (wer schon lange steht, wird seltener geliehen).
// Selbstprüfung im Sammler (scripts/collect/standzeit.mjs): Stichprobe je Lauf, nach 4 bzw. 12 Std. nachgesehen, ob das Fahrzeug (Verfolgung,
// letzte Bewegung) sich bewegt hat. Bewegung zählt auch, wenn ein Anbieter umsetzt oder einsammelt – die Chance ist daher eher zu hoch.
import { BANDS, cellOf, hourOf } from './pulse-track-rules.js';

export const STZ = Object.freeze({ version: 1, k: 6, hours: [4, 12], cls: [6 * 60, 24 * 60, 72 * 60], minN: 100, maxF: 3, minF: 0.1, obMin: 0.33, obMax: 3 });
const bandOfHour = (/** @type {number} */ h) => BANDS.findIndex(b => h >= b.from && h < b.to);

/**
 * Raten je Zelle und Band (Fahrtbeginne je Fahrzeugstunde) aus den Zelldateien einer Gemeinde: { cells: Map(Zelle → number[6]), city: number[6] }
 * oder null ohne Grundlage. Zeilen wie cells/: start×6 ab Index 4, present×6 ab 10; present ÷ bandRuns = mittlere Fahrzeuge im Band.
 * @param {any[]} cellDocs @param {string} ags
 */
export function rentRates(cellDocs, ags) {
  const nb = BANDS.length, cs = new Map(), tS = new Array(nb).fill(0), tH = new Array(nb).fill(0);
  for (const doc of cellDocs || []) {
    const m = doc?.munis?.[ags]; if (!m) continue;
    for (let b = 0; b < nb; b++) {
      const runs = doc.bandRuns?.[b] || 0, h = (doc.bandMin?.[b] || 0) / 60; if (!(runs > 0 && h > 0)) continue;
      for (const [cell, c] of Object.entries(m)) {
        if (c.length < 22) continue; const s = +c[4 + b] || 0, vh = ((+c[10 + b] || 0) / runs) * h; if (!(vh > 0) && !s) continue;
        let e = cs.get(cell); if (!e) cs.set(cell, e = { s: new Array(nb).fill(0), h: new Array(nb).fill(0) }); e.s[b] += s; e.h[b] += vh; tS[b] += s; tH[b] += vh;
      }
    }
  }
  if (!tH.some(x => x > 0)) return null;
  const city = tS.map((s, b) => (tH[b] > 0 ? s / tH[b] : 0)), cells = new Map();
  for (const [cell, e] of cs) cells.set(cell, e.s.map((s, b) => (s + STZ.k * city[b]) / (e.h[b] + STZ.k)));
  return { cells, city };
}

/** Standzeit-Klasse (0: unter 6 h, 1: 6–24 h, 2: 1–3 Tage, 3: länger) @param {number|null|undefined} idleMin */
export const standzeitCls = (idleMin) => (idleMin == null ? 0 : STZ.cls.filter(c => idleMin >= c).length);

/**
 * Chance auf eine Ausleihe in `hours` Stunden ab `at`: { p, rate (Summe der Stundenraten), f } oder null ohne Raten.
 * @param {any} R rentRates @param {number} lat @param {number} lon @param {number} at @param {number} hours @param {number} [f]
 */
export function rentChance(R, lat, lon, at, hours, f = 1) {
  if (!R) return null; const r = R.cells.get(cellOf(lat, lon)) || R.city; let sum = 0;
  for (let i = 0; i < hours; i++) { const b = bandOfHour(hourOf(at + i * 3600e3)); sum += r[b] ?? 0; }
  return { p: 1 - Math.exp(-f * sum), rate: sum, f };
}

/** Faktor je Klasse aus den gelernten Summen (abklingend: [n, Σ Rate·Stunden, Σ bewegt]) – Momentenschätzer −ln(1 − Anteil bewegt) ÷ mittlere Rate */
export function learnFactors(/** @type {Record<string, number[]>|null|undefined} */ sums) {
  const out = /** @type {Array<number|null>} */ ([]);
  for (let c = 0; c <= STZ.cls.length; c++) {
    const a = sums?.[c]; if (!a || a[0] < STZ.minN || !(a[1] > 0)) { out.push(null); continue; }
    const y = Math.min(0.999, a[2] / a[0]), f = -Math.log(1 - y) / (a[1] / a[0]); out.push(+Math.min(STZ.maxF, Math.max(STZ.minF, f)).toFixed(3));
  }
  return out;
}
/**
 * Korrektur je Anbieter und Tageszeit-Band (12.12.2026, N-8) auf den Faktor der Standzeit-Klasse: aus den Summen [n, Σ wirksame Rate (Rate ×
 * Klassenfaktor), Σ bewegt] je 'Anbieter|Band' derselbe Momentenschätzer, begrenzt auf obMin–obMax; nur ab minN nachgesehenen Fahrzeugen.
 * @param {Record<string, number[]>|null|undefined} sums @returns {Record<string, number>}
 */
export function learnOpBand(sums) {
  const out = /** @type {Record<string, number>} */ ({});
  for (const [k, a] of Object.entries(sums || {})) { if (a[0] < STZ.minN || !(a[1] > 0)) continue; const y = Math.min(0.999, a[2] / a[0]); out[k] = +Math.min(STZ.obMax, Math.max(STZ.obMin, -Math.log(1 - y) / (a[1] / a[0]))).toFixed(3); }
  return out;
}
/** Band-Index einer Uhrzeit (ms) @param {number} at */
export const bandAt = (at) => bandOfHour(hourOf(at));
/**
 * Faktor für ein Fahrzeug (1 ohne Lernwert): Klasse × Korrektur je Anbieter und Band des Prognosebeginns (seit 12.12.2026, opBand).
 * @param {any} doc Feld standzeit in ops-input/index.json @param {number|null|undefined} idleMin @param {string} [op] @param {number} [at]
 */
export const factorOf = (doc, idleMin, op, at) => (doc?.factors?.[standzeitCls(idleMin)] ?? 1) * (op != null && at != null ? doc?.opBand?.[`${op}|${bandAt(at)}`] ?? 1 : 1);
/** Sortierung „Ladenhüter zuerst“: geringste Chance auf Ausleihe in 4 Std. (rent4), bei Gleichstand und ohne Prognose längste Standzeit;
 * Fahrzeuge ohne Prognose vor denen mit (transitiv) @param {any} a @param {any} b */
export const staleFirst = (a, b) => (Number(a.rent4 != null) - Number(b.rent4 != null)) || (a.rent4 != null && a.rent4 !== b.rent4 ? a.rent4 - b.rent4 : 0) || (b.idleMin ?? 0) - (a.idleMin ?? 0);
