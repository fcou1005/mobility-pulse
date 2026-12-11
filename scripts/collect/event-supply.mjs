// Sammler, Teil der Phase „alarme“ (8.12.2026): bevorstehende Veranstaltungen (höchstens AL.EVENT.leadH Stunden vor Beginn) an Orten mit gemessener
// Wirkung, je Ort Bedarf (zuletzt gemessene zusätzliche Fahrtbeginne im Fenster) und verfügbare Fahrzeuge ≤ 500 m aus diesem Lauf
// (ctx.allVehicles, Stationen ohne Fahrzeugliste mit ihren buchbaren Rädern) → AL.snapshot events → Alarm „Veranstaltung ohne Fahrzeuge“.
// Auch für die Disposition (scripts/collect/… ops-input) nutzbar: dieselbe Liste steht in ctx.eventSupply.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as CX from '../../lib/pulse-context.js';
import * as EP from '../../lib/pulse-event-places.js';
import { EVENT } from '../../lib/pulse-alarme.js';
import { dayOf } from '../../lib/pulse-track.js';

const rd = async (/** @type {string} */ f) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : null);

/** @param {{ DATA: string, now: number, allVehicles?: any[], allStations?: any[], latest?: any, log: (s: string) => void }} ctx */
export async function upcomingSupply(ctx) {
  const { DATA, now } = ctx;
  try {
    const [vd, sp, cu, zt] = await Promise.all(['veranstaltungen.json', 'sport.json', 'ereignisse.json', 'auflagen/veranstaltungsziele.json'].map(f => rd(path.join(DATA, f)).catch(() => null)));
    const eff = vd?.wirkung?.orte || {}; if (!Object.keys(eff).length) return [];
    const fac = EP.targetFactors(zt?.items), ovFac = EP.overhangFactors(zt?.items); // gelernt aus den Treffern (8.12.2026) und den Nachmessungen des Überhangs (11.12.2026)
    const list = CX.eventList({ sport: sp, venues: vd, curated: cu?.ereignisse || [], now, pastDays: 0, aheadDays: 1 })
      .filter(e => (!e.noTime || e.noTime === 3) && e.beginn >= now && e.beginn - now <= (EVENT.leadH + EP.LEARN.earlierH) * 3600e3);
    const out = [], seen = new Set();
    for (const e of EP.placeEvents(list, { sport: sp, venues: vd }).sort((a, b) => a.beginn - b.beginn)) {
      const w = eff[e.key], L = fac[e.key]; if (!w || seen.has(e.key) || e.beginn - now > (EVENT.leadH + (L?.earlierH || 0)) * 3600e3) continue; seen.add(e.key);
      const s = EP.supplyNear(e, ctx.allVehicles || [], { stations: ctx.allStations || [] }), needBase = Math.max(0, Math.round(w[3] - w[4]));
      out.push({ key: `${e.key}|${e.beginn}`, pk: e.key, ags: e.ags[0], place: e.place, title: String(e.titel).replace(/ \([^)]*Anstoß[^)]*\)$/, ''), beginn: e.beginn, endMs: e.endMs ?? e.beginn + 4 * 3600e3,
        bis: String(e.bis || '').slice(11, 16), lat: e.lat, lon: e.lon, avail: s.n, ops: s.ops, need: Math.round(needBase * (L?.f ?? 1)), needBase, ist: w[3], base: w[4], ...(L ? { learned: L } : {}), ...(vd.wirkung.anreise?.[e.key]?.[2] >= EP.OVERHANG_MIN ? { ov: vd.wirkung.anreise[e.key][2], ...(ovFac[e.key] ? { ovF: ovFac[e.key].f, ...(ovFac[e.key].skip ? { ovSkip: true } : {}) } : {}) } : {}), ...(vd.wirkung.kurven?.[e.key] ? { curve: vd.wirkung.kurven[e.key].slice(0, 3) } : {}), ...(vd.wirkung.anreise?.[e.key]?.[1] > 0 ? { inflow: vd.wirkung.anreise[e.key][1] } : {}) });
      const x = /** @type {any} */ (out[out.length - 1]), og = EP.opTargets(x, ctx.latest?.municipalities?.[x.ags]?.operators); if (og.length) x.opTargets = og; // je Anbieter (8.12.2026)
    }
    return out;
  } catch (e) { ctx.log(`Veranstaltungen mit Bedarf: ${/** @type {any} */ (e)?.message || e}`); return []; }
}

/**
 * Für forecast/dispo.json venues (Disposition, lib/pulse-ops-extern.js eventSpots): je Gemeinde Orte mit Termin von now bis now + aheadH Stunden und
 * gemessener Wirkung → [[lat, lon, Ort, Titel, Beginn ms, Mehrbedarf, Faktor, Ende ms|null, Spitze min nach Ende|null, Dauer h|null, Anreise, Überhang|null]] (Mehrbedarf =
 * Ist − Grundlinie, Median, × gelernter Faktor aus den Treffern, EP.targetFactors; 1 = ungelernt; Spitze/Dauer aus wirkung.kurven); ohne solche Orte leer.
 * @param {{ DATA: string, now: number, log: (s: string) => void }} ctx @param {number} [aheadH]
 */
export async function venueTargets(ctx, aheadH = 8) {
  const { DATA, now } = ctx;
  try {
    const [vd, sp, cu, zt] = await Promise.all(['veranstaltungen.json', 'sport.json', 'ereignisse.json', 'auflagen/veranstaltungsziele.json'].map(f => rd(path.join(DATA, f)).catch(() => null)));
    const eff = vd?.wirkung?.orte || {}, out = /** @type {Record<string, any[][]>} */ ({}), fac = EP.targetFactors(zt?.items), ovFac = EP.overhangFactors(zt?.items), ovOp = EP.overhangOpShares(zt?.items); if (!Object.keys(eff).length) return out;
    const list = CX.eventList({ sport: sp, venues: vd, curated: cu?.ereignisse || [], now, pastDays: 1, aheadDays: 1 })
      .filter(e => (!e.noTime || e.noTime === 3) && e.beginn <= now + aheadH * 3600e3 && (e.endMs ?? e.beginn) >= now);
    const seen = new Set();
    for (const e of EP.placeEvents(list, { sport: sp, venues: vd }).sort((a, b) => a.beginn - b.beginn)) {
      const w = eff[e.key], ags = e.ags[0]; if (!w || !ags || seen.has(e.key)) continue; seen.add(e.key);
      const f = fac[e.key]?.f ?? 1, need = Math.round(Math.max(0, Math.round(w[3] - w[4])) * f); if (!need) continue;
      const k = vd.wirkung.kurven?.[e.key]; // Abreisekurve: Ende, Spitze in Minuten nach dem Ende, Dauer (8.12.2026, Format 1.23)
      const inflow = vd.wirkung.anreise?.[e.key]?.[1] || 0; // Anreise (8.12.2026, Format 1.24): kommen mit den Gästen, die Disposition bringt nur den Rest
      const ov = vd.wirkung.anreise?.[e.key]?.[2]; // Überhang (9.12.2026, Format 1.26): bleibt nach dem Ende stehen, die Disposition merkt die Abholung vor; seit 11.12.2026 × gelernter Faktor
      (out[ags] ??= []).push([+e.lat.toFixed(5), +e.lon.toFixed(5), e.place, String(e.titel).replace(/ \([^)]*Anstoß[^)]*\)$/, '').slice(0, 80), e.beginn, need, f, e.endMs ?? null, k ? k[1] : null, k ? k[2] : null, inflow, EP.overhangNoted(ov, ovFac[e.key]), ovOp[e.key] ?? null]); // 13. Wert (11.12.2026, Format 1.27): Anteil je Anbieter am Überhang
    }
    return out;
  } catch (e) { ctx.log(`Veranstaltungsziele: ${/** @type {any} */ (e)?.message || e}`); return {}; }
}

/**
 * Überhang in der 7-Tage-Vorschau (11.12.2026, S-5 der Arbeitsliste, forecast/dispo.json week.after): Termine der Tage days mit vorgemerktem Überhang
 * (wirkung.anreise × gelernter Faktor, EP.overhangNoted) → { AGS: [[Tag-Index, Fahrzeuge, Anteil je Anbieter oder null, Ort, Titel]] }; Tag = Ende
 * des Termins (Ortstag), sonst Beginn. Der Schichtplan der Woche zählt sie als zusätzliche Abholungen.
 * @param {{ DATA: string, now: number, log: (s: string) => void }} ctx @param {string[]} days
 */
export async function weekOverhang(ctx, days) {
  const { DATA, now } = ctx; if (!days?.length) return {};
  try {
    const [vd, sp, cu, zt] = await Promise.all(['veranstaltungen.json', 'sport.json', 'ereignisse.json', 'auflagen/veranstaltungsziele.json'].map(f => rd(path.join(DATA, f)).catch(() => null)));
    const ano = vd?.wirkung?.anreise || {}, ovFac = EP.overhangFactors(zt?.items), ovOp = EP.overhangOpShares(zt?.items), out = /** @type {Record<string, any[][]>} */ ({}); if (!Object.keys(ano).length) return out;
    const list = CX.eventList({ sport: sp, venues: vd, curated: cu?.ereignisse || [], now, pastDays: 0, aheadDays: days.length + 1 }).filter(e => !e.noTime || e.noTime === 3), seen = new Set();
    for (const e of EP.placeEvents(list, { sport: sp, venues: vd })) {
      const ags = e.ags[0], k = `${e.key}|${e.beginn}`; if (!ags || seen.has(k)) continue; seen.add(k);
      const n = EP.overhangNoted(ano[e.key]?.[2], ovFac[e.key]), d = days.indexOf(dayOf(e.endMs ?? e.beginn)); if (!n || d < 0) continue;
      (out[ags] ??= []).push([d, n, ovOp[e.key] ?? null, e.place, String(e.titel).replace(/ \([^)]*Anstoß[^)]*\)$/, '').slice(0, 80)]);
    }
    return out;
  } catch (e) { ctx.log(`Überhang der Woche: ${/** @type {any} */ (e)?.message || e}`); return {}; }
}

/**
 * Überhang nach dem Termin (8.12.2026, forecast/dispo.json venuesAfter, Format 1.25): Termine, die in den letzten backH Stunden geendet haben, an Orten,
 * an denen meist mehr Fahrzeuge ankommen als danach abfahren (wirkung.anreise Überhang ≥ EP.OVERHANG_MIN, × gelernter Faktor EP.overhangFactors, ohne Orte mit skip)
 * → { AGS: [[lat, lon, Ort, Titel, Ende ms, Überhang, Anteil je Anbieter (EP.overhangOpShares) oder null]] }.
 * Die Disposition nennt sie zum Einsammeln.
 * @param {{ DATA: string, now: number, log: (s: string) => void }} ctx
 */
export async function venuesAfter(ctx, backH = 12) {
  const { DATA, now } = ctx;
  try {
    const [vd, sp, cu, zt] = await Promise.all(['veranstaltungen.json', 'sport.json', 'ereignisse.json', 'auflagen/veranstaltungsziele.json'].map(f => rd(path.join(DATA, f)).catch(() => null)));
    const A = vd?.wirkung?.anreise || {}, out = /** @type {Record<string, any[][]>} */ ({}), ovFac = EP.overhangFactors(zt?.items), ovOp = EP.overhangOpShares(zt?.items); if (!Object.keys(A).length) return out;
    const list = CX.eventList({ sport: sp, venues: vd, curated: cu?.ereignisse || [], now, pastDays: 1, aheadDays: 0 }).filter(e => !e.noTime && (e.endMs ?? Infinity) <= now && e.endMs >= now - backH * 3600e3);
    const seen = new Set();
    for (const e of EP.placeEvents(list, { sport: sp, venues: vd })) {
      const ov = EP.overhangNoted(A[e.key]?.[2], ovFac[e.key]), ags = e.ags[0]; if (!ov || !ags || seen.has(e.key)) continue; seen.add(e.key);
      (out[ags] ??= []).push([+e.lat.toFixed(5), +e.lon.toFixed(5), e.place, String(e.titel).replace(/ \([^)]*Anstoß[^)]*\)$/, '').slice(0, 80), e.endMs, ov, ovOp[e.key] ?? null]);
    }
    return out;
  } catch (e) { ctx.log(`Überhang nach Terminen: ${/** @type {any} */ (e)?.message || e}`); return {}; }
}

/**
 * Protokoll der Veranstaltungsziele (auflagen/veranstaltungsziele.json, 8.12.2026): je Termin Bedarf und Fahrzeuge im Umkreis vor Beginn;
 * den Abgleich mit dem Ergebnis trägt die Phase sport-termine nach (venue-effect.mjs), den vorgemerkten Überhang misst overhangChecks nach. alarmed = Termine (Ort|Beginn) mit Alarm in diesem Lauf;
 * Rückgabe die Ergebnis-Meldungen gemeldeter Termine, die jetzt gemessen sind (targetResults).
 * @param {{ DATA: string, now: number, allVehicles?: any[], allStations?: any[], log: (s: string) => void }} ctx @param {any[]} supply @param {{ alarmed?: Set<string>|null }} [o]
 */
export async function recordTargets(ctx, supply, { alarmed = null } = /** @type {{ alarmed?: Set<string>|null }} */ ({})) {
  const f = path.join(ctx.DATA, 'auflagen', 'veranstaltungsziele.json');
  try {
    const doc = (await rd(f).catch(() => null)) || { version: 1, items: [] }; let items = doc.items || [];
    // Ergebnis nach dem Termin für gemeldete Ziele (8.12.2026): Nachtrag im Alarm-Protokoll und Feed, einmal je Termin
    const R = EP.targetResults(items, { now: ctx.now }); items = R.items;
    // dreimal in Folge vom Angebot begrenzt (9.12.2026): Alarm an die Anbieter mit der größten Lücke
    const S = EP.targetStreaks(items, { now: ctx.now }); items = S.items; R.results.push(...S.results);
    // Überhang nachmessen (10.12.2026): 2–6 h nach dem Ende die verfügbaren Fahrzeuge im Umkreis gegen den Stand vor Beginn
    const O = EP.overhangChecks(items, { now: ctx.now, vehicles: ctx.allVehicles || [], stations: ctx.allStations || [] }); items = O.items; R.results.push(...O.results);
    if (!supply?.length && !R.results.length) return [];
    for (const e of supply || []) items = EP.recordTarget(items, e, { now: ctx.now, day: dayOf(e.beginn), pk: e.pk, alarmed });
    // Überhang-Vorschau (11.12.2026, Runde M): einmal je Termin vor dem Ende, mit der erwarteten Zahl je Anbieter
    const P = EP.overhangPreviews(items, { now: ctx.now }); items = P.items; R.results.push(...P.results);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, JSON.stringify({ version: 1, at: ctx.now, hinweis: 'Veranstaltungsziele: Bedarf (zuletzt gemessene zusätzliche Fahrtbeginne ≤ 500 m) und verfügbare Fahrzeuge im Umkreis vor Beginn; measured nach dem Termin (lib/pulse-event-places.js matchTargets); alarmAt = Alarm gegeben, reportedAt = Ergebnis gemeldet', items }));
    return R.results;
  } catch (e) { ctx.log(`Veranstaltungsziele: ${/** @type {any} */ (e)?.message || e}`); return []; }
}
