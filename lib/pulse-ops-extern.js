// @ts-check
// Mobility Pulse – Disposition mit Prognose und ÖPNV (16.11.2026). Zwei Zuflüsse in den Plan, aus dem Schichtplan und Fahrertouren entstehen:
// 1. Prognose-Faktor: Das Nachfragemodell der Disposition ist der Mittelwert der letzten 7 Tage je Zelle und Tageszeit-Band. Die Prognose
//    (forecast/latest.json, Gemeinde je Stunde) sagt, ob die nächsten Stunden des Bands darüber oder darunter liegen (Wetter, Veranstaltungen,
//    Wochentag, Streik). Der Sammler schreibt dafür forecast/dispo.json: je Gemeinde die Prognose der nächsten 24 Stunden und das Mittel der
//    gemessenen Fahrtbeginne derselben Ortsstunde an den letzten baseDays Tagen aus derselben Quelle (forecast/series.json). Faktor = Prognose ÷
//    Mittel über die Stunden des Bands bei seinem nächsten Vorkommen, begrenzt auf min–max. Die Zählung der Zellen und die der Prognose
//    unterscheiden sich im Maßstab (Stuttgart 16.11.: Zellen 0,66 bis 0,85 der Prognose-Reihe je Band), darum das Verhältnis aus einer Quelle.
// 2. ÖPNV-Ziele: Stationen, die in den letzten 2 Stunden gestört waren (oepnv/<AGS>.json jetzt), ohne Fahrzeug des gewählten Anbieters in
//    radiusM und ohne Spot in der Nähe, werden zusätzliche Ziele mit target Fahrzeugen (höchstens max), damit Fahrgäste dort umsteigen können.

import { cellOf } from './pulse-track-rules.js';

export const DISPO_FC = Object.freeze({ baseDays: 7, minBase: 20, min: 0.5, max: 2, holdAbove: 1.15 });
// 3. Veranstaltungs-Ziele (8.12.2026): Orte mit Termin in den nächsten aheadH Stunden und gemessener Wirkung (forecast/dispo.json venues,
//    Sammler scripts/collect/event-supply.mjs venueTargets) werden Ziele mit target = gemessener Mehrbedarf × Anteil des Anbieters, minTarget–maxTarget.
export const EVENT_DISPO = Object.freeze({ aheadH: 6, max: 3, minTarget: 3, maxTarget: 25, endAfterH: 2, beforePeakMin: 30 });
/**
 * Bis wann die Fahrzeuge am Ort stehen sollen (8.12.2026): mit Ende und Abreisekurve beforePeakMin Minuten vor der Spitze, aber nicht nach dem Ende
 * (die ersten gehen mit dem Schlusspfiff); mit Ende ohne Kurve das Ende; ohne Ende Beginn + endAfterH Stunden (wie bis 8.12.).
 * @param {{ beginn: number, end?: number|null, peakMin?: number|null }} e
 */
export const eventReadyAt = (e) => (e.end ? e.end + Math.min(0, (e.peakMin ?? EVENT_DISPO.beforePeakMin) - EVENT_DISPO.beforePeakMin) * 60e3 : e.beginn + EVENT_DISPO.endAfterH * 3600e3);
export const OEPNV_DISPO = Object.freeze({ radiusM: 300, max: 5, target: 2, spotNearM: 300, maxFromSpotM: 2000 });
// 4. Lückenfüller (12.12.2026, N-1): Haltestellen mit Taktlücke (oepnv/<AGS>.json luecken) der heutigen Tagesart, deren Lücke in höchstens aheadH
//    Stunden beginnt oder gerade läuft, längste Lücke zuerst; gleiche Prüfungen wie die gestörten Stationen (kein Fahrzeug, kein Spot in der Nähe).
// 5. Einschränkungs-Ziele (12.12.2026, N-2): an Tagen mit angekündigter Einschränkung (einschraenkungen.tage heute ab minShare oder mit Ersatzverkehr)
//    die Halte der betroffenen Linien (halte, vom Sammler aus dem Fahrplan); target nach Anteil, ab strongShare strongTarget.
export const GAP_DISPO = Object.freeze({ aheadH: 3, max: 3, target: 2 });
export const EIN_DISPO = Object.freeze({ minShare: 0.05, max: 3, target: 2, strongShare: 0.15, strongTarget: 4 });
// Fahrplanwechsel-Ziele (12.12.2026, P-2): 14 Tage ab dem Wechsel die meistbedienten Halte entfallener oder gekürzter Linien (fahrplanwechsel.halte)
export const FPW_DISPO = Object.freeze({ days: 14, max: 3, target: 2 });
// Anschluss-Ziele (12.12.2026, P-3): Stationen, an denen ab minShare der gezählten Umstiege platzen (ab minPairs), höchstens max
export const UMS_DISPO = Object.freeze({ minShare: 0.15, minPairs: 50, max: 2, target: 2, lead: 1 });
const r1 = (/** @type {number} */ x) => Math.round(x * 10) / 10;
const M_LAT = 111320;
const distM = (/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c, /** @type {number} */ d) => { const dy = (c - a) * M_LAT, dx = (d - b) * M_LAT * Math.cos(((a + c) / 2) * Math.PI / 180); return Math.sqrt(dx * dx + dy * dy); };

/**
 * Sammler: forecast/dispo.json aus Prognose (latest, Familie Mikromobilität) und Stundenreihen (series). Rückgabe { at, from, local: [[Tag, Stunde]],
 * baseDays: [Tag], fields, ags: { AGS: [[Prognose je Horizont-Stunde], [Mittel gemessen je Horizont-Stunde]] } }; Gemeinden ohne Messwerte fehlen.
 */
/** @param {any} latest @param {any} series @param {any} [opts] */
export function dispoForecast(latest, series, { baseDays = DISPO_FC.baseDays, inScope = null } = {}) {
  const local = latest?.horizon?.local || [], today = series?.today || (local[0]?.[0] ?? '9999');
  const days = Object.keys(series?.days || {}).filter(d => d < today).sort().slice(-baseDays), out = /** @type {Record<string, number[][]>} */ ({}), todayIst = /** @type {Record<string, number[]>} */ ({});
  for (const [ags, f] of Object.entries(latest?.municipalities || {})) {
    const b = local.map(([, h]) => { let s = 0, n = 0; for (const d of days) { const a = series.days[d]?.[`ags:${ags}`]?.a?.[h]; if (Number.isFinite(a)) { s += a; n++; } } return n ? r1(s / n) : null; });
    if (!b.some(x => x != null && x > 0)) continue;
    out[ags] = [/** @type {number[]} */ (f).slice(0, local.length).map(r1), b.map(x => x ?? 0)];
    // heute bisher: gezählt gegen Plan (Stunden mit beiden Werten), für die Schranke im Browser (forecastFactor, todayRatio)
    const s = series?.days?.[today]?.[`ags:${ags}`]; let ist = 0, plan = 0;
    if (s?.a && s?.p) for (let h = 0; h < 24; h++) if (Number.isFinite(s.a[h]) && Number.isFinite(s.p[h])) { ist += s.a[h]; plan += s.p[h]; }
    if (plan > 0) todayIst[ags] = [Math.round(ist), Math.round(plan)];
  }
  return { at: latest?.generatedAt ?? null, from: latest?.horizon?.from ?? null, local, baseDays: days, fields: ['prognose', 'mittel_gemessen'], ags: out, today: todayIst, corrections: dispoCorrections(latest), ptRisk: dispoPtRisk(latest),
    ...(inScope ? { events: dispoEvents(latest, Object.keys(out), local, inScope) } : {}), week: dispoWeek(latest, series, today) };
}
/**
 * Angekündigtes im Horizont je Gemeinde (seit Format 1.15, 30.11.2026): aus latest.env.sources.upcoming die Einträge, die sich mit den Horizont-Stunden
 * überschneiden, als [von, bis, Titel] (Ortszeit wie in der Liste); inScope(e, ags) vom Sammler (lib/pulse-context.js upcomingInScope), damit die
 * Seite nichts davon laden muss. Die Disposition nennt sie unter dem Plan (Spiel, Messe, Streik), höchstens 3 je Gemeinde.
 */
/** @param {any} latest @param {string[]} agsList @param {any[]} local @param {(e: any, ags: string) => boolean} inScope */
export function dispoEvents(latest, agsList, local, inScope) {
  if (!local.length) return {};
  const pad = (/** @type {number} */ h) => String(h).padStart(2, '0'), a = `${local[0][0]}T${pad(local[0][1])}:00`, z = `${local.at(-1)[0]}T${pad(local.at(-1)[1])}:59`;
  const hit = (/** @type {any} */ e) => { const v = String(e.von || ''), b = String(e.bis || v), b2 = b.length === 10 ? `${b}T23:59` : b; return v <= z && b2 >= a; };
  const list = (latest?.env?.sources?.upcoming || []).filter(hit), out = /** @type {Record<string, string[][]>} */ ({});
  for (const ags of agsList) { const xs = list.filter(e => inScope(e, ags)).slice(0, 3).map(e => [String(e.von), String(e.bis || e.von), String(e.titel || e.art || '')]); if (xs.length) out[ags] = xs; }
  return out;
}
/**
 * Einfluss der ÖPNV-Prognose (Merkmal ptRisk) für den Reiter ÖPNV (seit Format 1.9): state on (im Modell) oder off, b = gelernte Wirkung
 * (log, Faktor exp(b), wie memory.effects), n = Fälle wie in der Einflüsse-Tabelle (env.support rows + memRows); null, solange die Prognose das Merkmal nicht kennt.
 */
/** @param {any} latest */
export function dispoPtRisk(latest) {
  const E = latest?.env; if (!(E?.keys || []).includes('ptRisk')) return null;
  const e = latest?.memory?.effects?.ptRisk, sup = E.support?.ptRisk;
  return { state: (E.active || []).includes('ptRisk') ? 'on' : 'off', b: e?.b ?? null, n: sup ? sup.rows + sup.memRows : (e?.n ?? 0) };
}
/**
 * Korrekturen der Prognose für die Anzeige in Disposition und Reiter ÖPNV (seit Format 1.2): on = in `prognose` eingerechnet; gate = Stand der
 * Freigabe (lib/pulse-forecast-select.js CORR_GATE); Störungskorrektur mit Faktor je gerade gestörter Gemeinde und Wirkdauer.
 */
/** @param {any} latest */
export function dispoCorrections(latest) {
  const g = (/** @type {any} */ x) => (x ? { on: !!x.on, why: x.why ?? null, since: x.since ?? null, n: x.n ?? 0, cases: x.cases ?? 0, ratio: x.ratio ?? null, p: x.p ?? null, need: x.need ?? null } : null);
  const S = latest?.stoerung, N = latest?.nowcast;
  return {
    stoerung: S ? { on: !!S.applied, gate: g(S.gate), learnUntil: S.learnUntil ?? null, maxLeadH: S.rule?.maxLeadH ?? null, tauH: S.rule?.tauH ?? null,
      cities: Object.fromEntries(Object.entries(S.now?.c || {}).map(([a, r]) => [a, /** @type {number[]} */ (r)[0]])) } : null,
    nowcast: N ? { on: !!N.applied, gate: g(N.gate), ratio: N.now?.ratio ?? null } : null,
  };
}

/**
 * Browser: Faktor für ein Band (Objekt { from, to } in Ortsstunden oder 'day') aus forecast/dispo.json. Nimmt die Horizont-Stunden des Bands bei
 * seinem nächsten Vorkommen (zusammenhängend ab der ersten), beim ganzen Tag alle 24. Rückgabe { factor, raw, fc, base, day, from, to } oder null.
 */
/** @param {any} doc @param {string} ags @param {{ from: number, to: number } | 'day'} band @param {any} [opts] */
export function forecastFactor(doc, ags, band, { minBase = DISPO_FC.minBase, min = DISPO_FC.min, max = DISPO_FC.max } = {}) {
  const row = doc?.ags?.[ags], local = doc?.local || []; if (!row || !local.length) return null;
  const inBand = (/** @type {number} */ h) => band === 'day' || (h >= band.from && h < band.to);
  let i0 = local.findIndex((/** @type {any[]} */ x) => inBand(x[1])); if (i0 < 0) return null;
  let i1 = i0; if (band === 'day') i1 = local.length - 1; else while (i1 + 1 < local.length && inBand(local[i1 + 1][1]) && local[i1 + 1][1] === local[i1][1] + 1) i1++;
  let fc = 0, base = 0; for (let i = i0; i <= i1; i++) { fc += row[0][i] || 0; base += row[1][i] || 0; }
  if (!(base >= minBase)) return null;
  const raw = fc / base, ti = doc?.today?.[ags], ratio = ti && ti[1] >= minBase ? ti[0] / ti[1] : null;
  // Schranke: liegt die Stadt heute deutlich über Plan, senkt die Prognose den Bedarf nicht (Stuttgart 18.11.2026: × 0,77 bei Ist +31 %)
  const held = raw < 1 && ratio != null && ratio >= DISPO_FC.holdAbove;
  return { factor: held ? 1 : Math.min(max, Math.max(min, raw)), raw: Math.round(raw * 1000) / 1000, fc: Math.round(fc), base: Math.round(base), day: local[i0][0], from: local[i0][1], to: local[i1][1] + 1, today: ratio == null ? null : Math.round(ratio * 1000) / 1000, held };
}

/**
 * Browser: zusätzliche Ziele an gestörten ÖPNV-Stationen. rows: jetzt.rows [Station, Name, lat, lon, Halte, ausgefallen, verspätet];
 * vehicles: verfügbare Fahrzeuge des Anbieters; spots: Spots der Disposition. Rückgabe Spot-ähnliche Objekte (cell 'pt:<Station>', rank ab firstRank).
 */
/** @param {any[][]} rows @param {any} o */
export function oepnvSpots(rows, { vehicles = [], spots = [], firstRank = 1, radiusM = OEPNV_DISPO.radiusM, max = OEPNV_DISPO.max, target = OEPNV_DISPO.target, spotNearM = OEPNV_DISPO.spotNearM, maxFromSpotM = OEPNV_DISPO.maxFromSpotM } = {}) {
  const out = [];
  for (const r of (rows || []).slice().sort((a, b) => (b[5] + b[6]) - (a[5] + a[6]) || b[4] - a[4])) {
    if (out.length >= max) break;
    const [id, name, lat, lon, n, skip, late] = r;
    if (vehicles.some((/** @type {any} */ v) => Math.abs(v.lat - lat) < 0.004 && distM(lat, lon, v.lat, v.lon) <= radiusM)) continue;
    if ([...spots, ...out].some((/** @type {any} */ s) => distM(lat, lon, s.lat, s.lon) <= spotNearM)) continue;
    // nur in Reichweite der Spots mit Nachfrage: Stationen am Stadtrand verlängerten die Touren (Stuttgart 18.11.2026: 52 und 58 km für 23 Fahrzeuge)
    if (spots.length && !spots.some((/** @type {any} */ s) => distM(lat, lon, s.lat, s.lon) <= maxFromSpotM)) continue;
    out.push({ rank: firstRank + out.length, cell: `pt:${id}`, lat, lon, target, score: 0, oepnv: { name, bad: skip + late, n } });
  }
  return out;
}

/** Halt ohne Fahrzeug des Anbieters in radiusM, ohne Spot in spotNearM, in Reichweite der Spots mit Nachfrage @param {number} lat @param {number} lon @param {any} o */
function freeStop(lat, lon, { vehicles, spots, out, radiusM = OEPNV_DISPO.radiusM, spotNearM = OEPNV_DISPO.spotNearM, maxFromSpotM = OEPNV_DISPO.maxFromSpotM }) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  if (vehicles.some((/** @type {any} */ v) => Math.abs(v.lat - lat) < 0.004 && distM(lat, lon, v.lat, v.lon) <= radiusM)) return false;
  if ([...spots, ...out].some((/** @type {any} */ s) => distM(lat, lon, s.lat, s.lon) <= spotNearM)) return false;
  return !spots.length || spots.some((/** @type {any} */ s) => distM(lat, lon, s.lat, s.lon) <= maxFromSpotM);
}
/**
 * Browser: Lückenfüller (N-1). G: oepnv/<AGS>.json luecken; kind: Tagesart heute (0 Mo–Fr, 1 Sa, 2 So); minNow: Minute ab Mitternacht (Ortszeit).
 * label(Name, von, bis) für das Ziel. Rückgabe Spot-ähnliche Objekte (cell 'gap:<Name>', oepnv { name, label, why: 'gap', gap: [von, bis] }).
 * @param {any} G @param {any} o
 */
export function gapSpots(G, { kind, minNow, vehicles = [], spots = [], firstRank = 1, label = (/** @type {string} */ n) => n, aheadH = GAP_DISPO.aheadH, max = GAP_DISPO.max, target = GAP_DISPO.target } = {}) {
  const out = [], seen = new Set();
  for (const r of (G?.rows || []).filter((/** @type {any[]} */ x) => x[3] === kind && x[5] > minNow && x[4] - minNow <= aheadH * 60).sort((/** @type {any[]} */ a, /** @type {any[]} */ b) => (b[5] - b[4]) - (a[5] - a[4]) || b[6] - a[6])) {
    if (out.length >= max) break; if (seen.has(r[0])) continue; seen.add(r[0]);
    if (!freeStop(r[1], r[2], { vehicles, spots, out })) continue;
    out.push({ rank: firstRank + out.length, cell: `gap:${r[0]}`, lat: r[1], lon: r[2], target, score: 0, oepnv: { name: r[0], label: label(r[0], r[4], r[5]), why: 'gap', gap: [r[4], r[5]] } });
  }
  return out;
}
/**
 * Browser: Einschränkungs-Ziele (N-2). E: oepnv/<AGS>.json einschraenkungen; today: Ortstag. label(Name, Anteil) für das Ziel.
 * Rückgabe Spot-ähnliche Objekte (cell 'ein:<Name>', oepnv { name, label, why: 'ein', share }).
 * @param {any} E @param {any} o
 */
export function einSpots(E, { today, vehicles = [], spots = [], firstRank = 1, label = (/** @type {string} */ n) => n, max = EIN_DISPO.max } = {}) {
  const r = (E?.tage || []).find((/** @type {any[]} */ x) => x[0] === today && (x[1] >= EIN_DISPO.minShare || x[3] > 0)), out = [];
  if (!r?.[4]?.length) return out;
  const target = r[1] >= EIN_DISPO.strongShare ? EIN_DISPO.strongTarget : EIN_DISPO.target;
  for (const [name, lat, lon] of r[4]) { if (out.length >= max) break; if (!freeStop(lat, lon, { vehicles, spots, out })) continue;
    out.push({ rank: firstRank + out.length, cell: `ein:${name}`, lat, lon, target, score: 0, oepnv: { name, label: label(name, r[1]), why: 'ein', share: r[1] } }); }
  return out;
}

/**
 * Browser: zusätzliche Ziele an Veranstaltungsorten. rows: forecast/dispo.json venues[AGS] = [[lat, lon, Ort, Titel, Beginn ms, Mehrbedarf, Faktor?]]
 * (Faktor seit 1.22: aus den Treffern gelernt, im Mehrbedarf schon enthalten; seit 1.23 Ende ms, Spitze min nach Ende, Dauer h – event.ready = eventReadyAt;
 * seit 1.24 Anreise – Ziel = (Mehrbedarf − Anreise) × Anteil);
 * share = Anteil des Anbieters an der Nachfrage. Nur Termine, die in höchstens aheadH Stunden beginnen oder vor höchstens endAfterH Stunden begannen.
 * Rückgabe Spot-ähnliche Objekte (cell 'ev:<n>', rank ab firstRank, event { place, title, beginn, need }).
 */
/** @param {any[][]|null|undefined} rows @param {any} o */
export function eventSpots(rows, { now = Date.now(), share = 1, firstRank = 1, aheadH = EVENT_DISPO.aheadH, max = EVENT_DISPO.max, minTarget = EVENT_DISPO.minTarget, maxTarget = EVENT_DISPO.maxTarget, endAfterH = EVENT_DISPO.endAfterH } = {}) {
  const out = [];
  for (const [lat, lon, place, title, beginn, need, factor = 1, end = null, peakMin = null, durH = null, inflow = 0] of (rows || []).slice().sort((a, b) => b[5] - (b[10] || 0) - (a[5] - (a[10] || 0)))) {
    // im Plan bis zur Spitze der Abreise (Ende + Spitze), ohne Ende wie bisher bis Beginn + endAfterH
    const until = end ? end + Math.max(0, peakMin ?? 0) * 60e3 : beginn + endAfterH * 3600e3;
    if (out.length >= max || !(beginn - now <= aheadH * 3600e3 && now <= until)) continue;
    // Anreise (8.12.2026, Format 1.24): was mit den Gästen ankommt, muss die Disposition nicht bringen
    const tg = Math.round(Math.max(0, need - (inflow || 0)) * share); if (tg < minTarget || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    out.push({ rank: firstRank + out.length, cell: `ev:${out.length}`, lat, lon, target: Math.min(maxTarget, tg), score: 0, event: { place, title, beginn, need, factor, end, peakMin, durH, inflow: inflow || 0, ready: eventReadyAt({ beginn, end, peakMin }) } });
  }
  return out;
}

/**
 * Browser: Überhang nach dem Termin als Abholpunkte (9.12.2026). rows: forecast/dispo.json venuesAfter[AGS] = [[lat, lon, Ort, Titel, Ende ms, Überhang]]
 * (alle Anbieter). Ab fromH Stunden nach dem Ende (die Abreise ist dann meist vorbei) bis backH Stunden danach: die nächsten round(Überhang × share)
 * verfügbaren Fahrzeuge des Anbieters im Umkreis radiusM werden Überschuss (planRebalance afterEvent). Nicht, solange der Ort noch Ziel ist (exclude).
 * Seit 11.12.2026 (Format 1.27) mit 7. Wert Anteil je Anbieter: dann round(Überhang × Anteil von op) statt × share.
 * Rückgabe [{ place, title, endMs, lat, lon, n, vehicles }].
 */
export const AFTER_DISPO = Object.freeze({ radiusM: 500, fromH: 2, backH: 12, minN: 3, maxN: 25, max: 3 });
/** @param {any[][]|null|undefined} rows @param {any} o */
export function afterPickups(rows, { now = Date.now(), share = 1, op = null, vehicles = [], exclude = [], radiusM = AFTER_DISPO.radiusM, fromH = AFTER_DISPO.fromH, backH = AFTER_DISPO.backH, minN = AFTER_DISPO.minN, maxN = AFTER_DISPO.maxN, max = AFTER_DISPO.max } = {}) {
  const out = [], used = new Set();
  for (const [lat, lon, place, title, endMs, ov, opShare] of (rows || []).slice().sort((a, b) => b[5] - a[5])) {
    if (out.length >= max || !Number.isFinite(lat) || !Number.isFinite(lon) || !(now >= endMs + fromH * 3600e3 && now <= endMs + backH * 3600e3)) continue;
    if (exclude.some((/** @type {any} */ s) => distM(lat, lon, s.lat, s.lon) <= radiusM)) continue;
    const want = Math.min(maxN, Math.round(ov * ((op != null ? opShare?.[op] : null) ?? share))); if (want < minN) continue; // opShare (11.12.2026): gelernter Anteil des Anbieters
    const near = vehicles.filter((/** @type {any} */ v) => !used.has(v) && Math.abs(v.lat - lat) < 0.006).map((/** @type {any} */ v) => [v, distM(lat, lon, v.lat, v.lon)]).filter((/** @type {any[]} */ x) => x[1] <= radiusM).sort((/** @type {any[]} */ a, /** @type {any[]} */ b) => a[1] - b[1]).slice(0, want).map((/** @type {any[]} */ x) => x[0]);
    if (near.length < minN) continue;
    for (const v of near) used.add(v);
    out.push({ place, title, endMs, lat, lon, n: near.length, vehicles: near });
  }
  return out;
}

/**
 * Browser: Überhang vormerken (9.12.2026): Termine, deren Abholung noch nicht dran ist (jetzt vor Ende + fromH, höchstens aheadH Stunden voraus) –
 * aus dispo venues (12. Wert Überhang, Format 1.26) und venuesAfter (gerade geendet). at = frühester Zeitpunkt der Abholung, n = round(Überhang × share).
 * Seit 11.12.2026 mit dem gelernten Anteil von op (venues 13., venuesAfter 7. Wert), sonst share.
 * Rückgabe [{ place, title, endMs, at, n, lat, lon }] nach at; ab at nimmt afterPickups die Fahrzeuge in den Plan.
 */
/** @param {any[][]|null|undefined} venues @param {any[][]|null|undefined} after @param {any} o */
export function afterSoon(venues, after, { now = Date.now(), share = 1, op = null, fromH = AFTER_DISPO.fromH, minN = AFTER_DISPO.minN, maxN = AFTER_DISPO.maxN, aheadH = 24 } = {}) {
  const out = [], seen = new Set();
  const add = (/** @type {number} */ lat, /** @type {number} */ lon, /** @type {string} */ place, /** @type {string} */ title, /** @type {number} */ endMs, /** @type {number} */ ov, /** @type {Record<string, number>|null|undefined} */ opShare) => {
    if (!Number.isFinite(endMs) || !(ov > 0)) return; const at = endMs + fromH * 3600e3, k = `${place}|${endMs}`, n = Math.min(maxN, Math.round(ov * ((op != null ? opShare?.[op] : null) ?? share)));
    if (!(now < at && at - now <= aheadH * 3600e3) || seen.has(k) || n < minN) return; seen.add(k); out.push({ place, title, endMs, at, n, lat, lon }); };
  for (const r of venues || []) add(r[0], r[1], r[2], r[3], r[7], r[11], r[12]);
  for (const r of after || []) add(r[0], r[1], r[2], r[3], r[4], r[5], r[6]);
  return out.sort((a, b) => a.at - b.at);
}

/**
 * Browser: Wirkung der Störungskorrektur für eine gerade gestörte Gemeinde aus forecast/dispo.json. Rückgabe { f, on, extra (Fahrtbeginne mehr
 * oder weniger in den Wirkstunden), share (relativ), hours, gate } oder null (Gemeinde nicht gestört, keine Prognose).
 */
/** @param {any} doc @param {string} ags */
export function ptCorrectionOf(doc, ags) {
  const S = doc?.corrections?.stoerung, f = S?.cities?.[ags], row = doc?.ags?.[ags]?.[0]; if (!S || !Number.isFinite(f) || !row) return null;
  const L = Math.min(S.maxLeadH ?? 3, row.length), tau = S.tauH ?? 2; let raw = 0, extra = 0;
  for (let k = 0; k < L; k++) { const lf = 1 + (f - 1) * Math.exp(-k / tau), r = S.on ? (row[k] || 0) / lf : (row[k] || 0); raw += r; extra += r * (lf - 1); }
  return { f, on: !!S.on, extra: Math.round(extra * 10) / 10, share: raw > 0 ? extra / raw : null, hours: L, gate: S.gate || null, learnUntil: S.learnUntil ?? null };
}
/**
 * Wochenausblick für den Schichtplan der Disposition (2.12.2026): erwartete Fahrtbeginne je Tag (latest.week.ags, gezählt) und heute insgesamt
 * (gezählt bis jetzt, danach Live-Prognose, sonst Plan; series.days[heute]) – der Browser rechnet die Aufträge des Plans damit auf die Woche hoch.
 * @param {any} latest @param {any} series @param {string} today
 */
export function dispoWeek(latest, series, today) {
  const W = latest?.week; if (!W?.days?.length || !W.ags) return null;
  /** @type {Record<string, number>} */ const tot = {};
  for (const ags of Object.keys(W.ags)) { const s = series?.days?.[today]?.[`ags:${ags}`]; if (!s) continue; let v = 0, n = 0;
    for (let h = 0; h < 24; h++) { const x = Number.isFinite(s.a?.[h]) ? s.a[h] : Number.isFinite(s.l?.[h]) ? s.l[h] : s.p?.[h]; if (Number.isFinite(x)) { v += x; n++; } }
    if (n >= 20) tot[ags] = Math.round(v); }
  return { days: W.days, today, ags: W.ags, todayTotal: tot };
}

/** Halte-Liste [[Name, lat, lon, …]] → Ziele (P-2/P-3), gleiche Prüfung wie die gestörten Stationen (freeStop) @param {any[][]} rows @param {any} o */
function listSpots(rows, { why, label, vehicles, spots, firstRank, max, target, extra = (/** @type {any[]} */ r) => ({}) }) {
  const out = [];
  for (const r of rows) { if (out.length >= max) break; const [name, lat, lon] = r; if (!freeStop(lat, lon, { vehicles, spots, out })) continue;
    out.push({ rank: firstRank + out.length, cell: `${why}:${name}`, lat, lon, target, score: 0, oepnv: { name, label: label(r), why, ...extra(r) } }); }
  return out;
}
/**
 * Browser: Fahrplanwechsel-Ziele (P-2). F: oepnv/<AGS>.json fahrplanwechsel; today: Ortstag; aktiv ab tag für days Tage. label(Name) für das Ziel.
 * @param {any} F @param {any} o
 */
export function fpwSpots(F, { today, vehicles = [], spots = [], firstRank = 1, label = (/** @type {string} */ n) => n } = {}) {
  if (!F?.halte?.length || !F.tag || today < F.tag || (Date.parse(`${today}T12:00:00Z`) - Date.parse(`${F.tag}T12:00:00Z`)) / 864e5 >= FPW_DISPO.days) return [];
  return listSpots(F.halte, { why: 'fpw', label: (r) => label(r[0]), vehicles, spots, firstRank, max: FPW_DISPO.max, target: FPW_DISPO.target });
}
/**
 * Browser: Anschluss-Ziele (P-3). U: oepnv/<AGS>.json anschluss (rows [Station, lat, lon, Paare, geplatzt, Anteil, Linien, Spitze]). label(Name, Anteil).
 * hour (Q-3): Ortsstunde; Stationen mit Spitzenzeit [von, bis) nur von lead Stunden davor bis zu ihrem Ende (ohne Spitze immer).
 * @param {any} U @param {any} o
 */
export function umsSpots(U, { vehicles = [], spots = [], firstRank = 1, hour = /** @type {number|null} */ (null), label = (/** @type {string} */ n, /** @type {number} */ _s, /** @type {number[]|null} */ _pk) => n } = {}) {
  const inPeak = (/** @type {number[]|null|undefined} */ pk) => hour == null || !pk?.length || (hour >= pk[0] - UMS_DISPO.lead && hour < pk[1]);
  const rows = (U?.rows || []).filter((/** @type {any[]} */ r) => r[5] >= UMS_DISPO.minShare && r[3] >= UMS_DISPO.minPairs && inPeak(r[7]));
  return listSpots(rows, { why: 'ums', label: (r) => label(r[0], r[5], r[7]?.length ? r[7] : null), vehicles, spots, firstRank, max: UMS_DISPO.max, target: UMS_DISPO.target, extra: (r) => ({ share: r[5] }) });
}

// 9. Wettbewerb an den Zielen (12.12.2026, N-7, ops-input/wettbewerb/<AGS>.json aus scripts/collect/wettbewerb.mjs): Spots, in deren Zelle ein
//    anderer Anbieter in den letzten 7 Tagen gegenüber den 7 davor mindestens minGrow Fahrzeuge im Mittel zugelegt hat und jetzt mindestens
//    factor-mal so viele hat. Nur ein Hinweis beim Umsetzen (dort wächst die Konkurrenz), kein Einfluss auf Ziele oder Mengen.
export const WB_DISPO = Object.freeze({ minGrow: 2, factor: 1.5, max: 3 });
/**
 * @param {any} W Wettbewerb-Dokument @param {{ rank: number, lat: number, lon: number, cell?: string }[]} spots @param {string|null} own gewählter Anbieter
 * @returns {{ rank: number, op: string, now: number, prev: number }[]} stärkstes Wachstum je Spot, nach Wachstum, höchstens max
 */
export function wbHints(W, spots, own) {
  if (!W?.rows?.length || !W.runs?.[1] || !own) return [];
  /** @type {Map<string, any[]>} */ const by = new Map();
  for (const r of W.rows) if (r[1] !== own && r[2] != null && r[3] != null && r[2] - r[3] >= WB_DISPO.minGrow && r[2] >= WB_DISPO.factor * r[3]) { const x = by.get(r[0]); if (!x || r[2] - r[3] > x[2] - x[3]) by.set(r[0], r); }
  const out = [];
  for (const s of spots || []) { const r = by.get(s.cell && /^-?\d+:-?\d+$/.test(s.cell) ? s.cell : cellOf(s.lat, s.lon)); if (r) out.push({ rank: s.rank, op: r[1], now: r[2], prev: r[3] }); }
  return out.sort((a, b) => b.now - b.prev - (a.now - a.prev)).slice(0, WB_DISPO.max);
}
