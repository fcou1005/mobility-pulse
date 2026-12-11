// @ts-check
// Mobility Pulse — Anschluss-Ampel (11.12.2026, ÖPNV-3 der Arbeitsliste): „Kriege ich an dieser Station von Linie A die Linie B?“
// Ankunft der Fahrt A und Abfahrt der Fahrt B stehen in der Live-Datei mit der gemeldeten Verspätung. Wie sich beide Verspätungen bis dahin noch
// ändern, kommt aus der Ankunfts-Prognose (lib/pulse-oepnv-ankunft.js, Feld ankunft): Verteilung je Verkehrsart, Verspätung jetzt und Abstand.
// Anschluss klappt, wenn Ankunft A + Änderung A + Umstiegszeit ≤ Abfahrt B + Änderung B. Beide Änderungen gelten als unabhängig (Fahrten derselben
// Störung hängen zusammen – dann ist die Ampel eher zu vorsichtig). Fahrten ohne Echtzeit rechnen mit Verspätung 0 jetzt.
// Ohne Lernwerte (neue Stadt, erste Tage): nur der Puffer aus den gemeldeten Zeiten, als solcher gekennzeichnet.
import { ANK, d0Bin, dtBin } from './pulse-oepnv-ankunft.js';

export const ANS = Object.freeze({ minT: 3, choices: [2, 3, 5, 8], maxWaitMin: 30, green: 0.9, yellow: 0.6, bufGreen: 3, bufYellow: 1, max: 8, steps: 4 });

/** Stützstellen der Änderung (Minuten) mit Gewicht: je Klasse steps gleich verteilte Punkte (offene Ränder bis lo/hi) */
function points(/** @type {number[]} */ h) {
  const lows = [ANK.lo, ...ANK.edges], highs = [...ANK.edges, ANK.hi], out = /** @type {Array<[number, number]>} */ ([]), s = ANS.steps;
  for (let i = 0; i < h.length; i++) if (h[i] > 0) for (let k = 0; k < s; k++) out.push([lows[i] + ((k + 0.5) / s) * (highs[i] - lows[i]), h[i] / s]);
  return out;
}
/** Verteilung der Änderung für eine Fahrt (Klassenanteile) oder null @param {any} doc @param {string} art @param {number} d0 @param {number} dt */
function distOf(doc, art, d0, dt) {
  if (!doc?.rows) return null; const d = d0Bin(d0), b = dtBin(Math.max(0, dt)), i = doc.rows.findIndex((/** @type {any[]} */ r) => r[0] === art && r[1] === d && r[2] === b);
  return i >= 0 && doc.hist?.[i] ? points(doc.hist[i]) : null;
}

/**
 * Chance, dass der Anschluss klappt: { p, level ('ok'|'knapp'|'wackelt'), learned } – p null ohne Lernwerte (dann level aus dem Puffer).
 * a, b: Einträge der Tafel (lib/pulse-oepnv-tafel.js departures: at, art, verspaetung_s, plan).
 * @param {any} doc Feld ankunft @param {any} a Ankunft @param {any} b Abfahrt @param {{ now: number, minT?: number }} o
 */
export function connectChance(doc, a, b, { now, minT = ANS.minT }) {
  const slack = (b.at - a.at) / 60e3 - minT, d0 = (/** @type {any} */ x) => (x.plan || x.verspaetung_s == null ? 0 : x.verspaetung_s / 60);
  const A = distOf(doc, a.art, d0(a), (a.at - now) / 60e3), B = distOf(doc, b.art, d0(b), (b.at - now) / 60e3);
  if (!A || !B) return { p: null, level: slack >= ANS.bufGreen ? 'ok' : slack >= ANS.bufYellow ? 'knapp' : 'wackelt', learned: false, slack };
  let p = 0; for (const [xa, wa] of A) for (const [xb, wb] of B) if (xa - xb <= slack) p += wa * wb;
  p = Math.min(1, Math.max(0, p));
  return { p, level: p >= ANS.green ? 'ok' : p >= ANS.yellow ? 'knapp' : 'wackelt', learned: true, slack };
}

/**
 * Anschlüsse einer Ankunft: je Linie und Ziel die erste Abfahrt einer anderen Linie, die frühestens Umstiegszeit − 1 Min. und höchstens maxWaitMin nach der Ankunft
 * fährt, mit Chance. deps = departures(live, Station, now) (enthält auch Fahrten, die hier enden). Rückgabe nach Abfahrt, höchstens max.
 * @param {any} doc @param {any[]} deps @param {any} arr @param {{ now: number, minT?: number }} o
 */
export function connections(doc, deps, arr, { now, minT = ANS.minT }) {
  const seen = new Set(), out = [];
  for (const d of [...deps].sort((x, y) => x.at - y.at)) {
    if (d === arr || d.endet || (d.linie && d.linie === arr.linie) || d.at < arr.at + (minT - 1) * 60e3 || d.at > arr.at + ANS.maxWaitMin * 60e3) continue;
    const k = `${d.linie}|${d.ziel}`; if (seen.has(k)) continue; seen.add(k);
    out.push({ dep: d, ...connectChance(doc, arr, d, { now, minT }) }); if (out.length >= ANS.max) break;
  }
  return out;
}
