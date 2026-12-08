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

/** @param {{ DATA: string, now: number, allVehicles?: any[], allStations?: any[], log: (s: string) => void }} ctx */
export async function upcomingSupply(ctx) {
  const { DATA, now } = ctx;
  try {
    const [vd, sp, cu] = await Promise.all(['veranstaltungen.json', 'sport.json', 'ereignisse.json'].map(f => rd(path.join(DATA, f)).catch(() => null)));
    const eff = vd?.wirkung?.orte || {}; if (!Object.keys(eff).length) return [];
    const list = CX.eventList({ sport: sp, venues: vd, curated: cu?.ereignisse || [], now, pastDays: 0, aheadDays: 1 })
      .filter(e => (!e.noTime || e.noTime === 3) && e.beginn >= now && e.beginn - now <= EVENT.leadH * 3600e3);
    const out = [], seen = new Set();
    for (const e of EP.placeEvents(list, { sport: sp, venues: vd }).sort((a, b) => a.beginn - b.beginn)) {
      const w = eff[e.key]; if (!w || seen.has(e.key)) continue; seen.add(e.key);
      const s = EP.supplyNear(e, ctx.allVehicles || [], { stations: ctx.allStations || [] });
      out.push({ key: `${e.key}|${e.beginn}`, pk: e.key, ags: e.ags[0], place: e.place, title: String(e.titel).replace(/ \([^)]*Anstoß[^)]*\)$/, ''), beginn: e.beginn, endMs: e.endMs ?? e.beginn + 4 * 3600e3,
        bis: String(e.bis || '').slice(11, 16), lat: e.lat, lon: e.lon, avail: s.n, ops: s.ops, need: Math.max(0, Math.round(w[3] - w[4])), ist: w[3], base: w[4] });
    }
    return out;
  } catch (e) { ctx.log(`Veranstaltungen mit Bedarf: ${/** @type {any} */ (e)?.message || e}`); return []; }
}

/**
 * Für forecast/dispo.json venues (Disposition, lib/pulse-ops-extern.js eventSpots): je Gemeinde Orte mit Termin von now bis now + aheadH Stunden und
 * gemessener Wirkung → [[lat, lon, Ort, Titel, Beginn ms, Mehrbedarf]] (Mehrbedarf = Ist − Grundlinie, Median); ohne solche Orte leer.
 * @param {{ DATA: string, now: number, log: (s: string) => void }} ctx @param {number} [aheadH]
 */
export async function venueTargets(ctx, aheadH = 8) {
  const { DATA, now } = ctx;
  try {
    const [vd, sp, cu] = await Promise.all(['veranstaltungen.json', 'sport.json', 'ereignisse.json'].map(f => rd(path.join(DATA, f)).catch(() => null)));
    const eff = vd?.wirkung?.orte || {}, out = /** @type {Record<string, any[][]>} */ ({}); if (!Object.keys(eff).length) return out;
    const list = CX.eventList({ sport: sp, venues: vd, curated: cu?.ereignisse || [], now, pastDays: 1, aheadDays: 1 })
      .filter(e => (!e.noTime || e.noTime === 3) && e.beginn <= now + aheadH * 3600e3 && (e.endMs ?? e.beginn) >= now);
    const seen = new Set();
    for (const e of EP.placeEvents(list, { sport: sp, venues: vd }).sort((a, b) => a.beginn - b.beginn)) {
      const w = eff[e.key], ags = e.ags[0]; if (!w || !ags || seen.has(e.key)) continue; seen.add(e.key);
      const need = Math.max(0, Math.round(w[3] - w[4])); if (!need) continue;
      (out[ags] ??= []).push([+e.lat.toFixed(5), +e.lon.toFixed(5), e.place, String(e.titel).replace(/ \([^)]*Anstoß[^)]*\)$/, '').slice(0, 80), e.beginn, need]);
    }
    return out;
  } catch (e) { ctx.log(`Veranstaltungsziele: ${/** @type {any} */ (e)?.message || e}`); return {}; }
}

/**
 * Protokoll der Veranstaltungsziele (auflagen/veranstaltungsziele.json, 8.12.2026): je Termin Bedarf und Fahrzeuge im Umkreis vor Beginn;
 * den Abgleich mit dem Ergebnis trägt die Phase sport-termine nach (venue-effect.mjs).
 * @param {{ DATA: string, now: number, log: (s: string) => void }} ctx @param {any[]} supply
 */
export async function recordTargets(ctx, supply) {
  if (!supply?.length) return;
  const f = path.join(ctx.DATA, 'auflagen', 'veranstaltungsziele.json');
  try {
    const doc = (await rd(f).catch(() => null)) || { version: 1, items: [] }; let items = doc.items || [];
    for (const e of supply) items = EP.recordTarget(items, e, { now: ctx.now, day: dayOf(e.beginn), pk: e.pk });
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, JSON.stringify({ version: 1, at: ctx.now, hinweis: 'Veranstaltungsziele: Bedarf (zuletzt gemessene zusätzliche Fahrtbeginne ≤ 500 m) und verfügbare Fahrzeuge im Umkreis vor Beginn; measured nach dem Termin (lib/pulse-event-places.js matchTargets)', items }));
  } catch (e) { ctx.log(`Veranstaltungsziele: ${/** @type {any} */ (e)?.message || e}`); }
}
