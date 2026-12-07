// Sammler, Teil der Phase „alarme“ (7.12.2026): Wochenbericht am Montag ab 6 Uhr Ortszeit (lib/pulse-weekly.js) → auflagen/wochenbericht.json
// (alle Gemeinden mit Feed und mindestens WEEKLY.minTrips Fahrten) und per ntfy an dieselben Gemeinden wie das Tagesbriefing (BRIEFING_AGS).
// Einmal je Woche: der Schlüssel der Berichtswoche steht in der Datei; fällt der Montag aus, kommt der Bericht am Dienstag.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as W from '../../lib/pulse-weekly.js';
import * as CX from '../../lib/pulse-context.js';
import * as EP from '../../lib/pulse-event-places.js';
import { dayOf, hourOf } from '../../lib/pulse-track.js';
import { ZONE } from '../../lib/pulse-zone.js';

const rd = async (/** @type {string} */ f) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : null);

/**
 * @param {{ DATA: string, now: number, log: (s: string) => void }} ctx
 * @param {{ agsList: string[], name: (ags: string) => string, items: any[], topic?: string|null, pushTo?: string[], base: string }} o
 */
export async function weeklyReport(ctx, { agsList, name, items, topic = null, pushTo = [], base }) {
  const { DATA, now, log } = ctx, file = path.join(DATA, 'auflagen', 'wochenbericht.json');
  try {
    const prev = await rd(file).catch(() => null), week = W.weeklyDue(prev?.woche?.key ?? null, dayOf(now), hourOf(now));
    if (!week) return;
    const [sum, sp, vd, cu] = await Promise.all(['events/daily-summary.json', 'sport.json', 'veranstaltungen.json', 'ereignisse.json'].map(f => rd(path.join(DATA, f)).catch(() => null)));
    if (!sum) { log('Wochenbericht: events/daily-summary.json fehlt'); return; }
    // Alarme der Woche je Gemeinde und Art (Bündel zählen bei ihren Gemeinden nicht doppelt: nur Einträge mit Gemeinde-Kennziffer)
    const t0 = Date.parse(`${week.von}T00:00:00Z`) - 14 * 3600e3, t1 = Date.parse(`${week.bis}T23:59:59Z`) + 14 * 3600e3, al = /** @type {Record<string, Record<string, number>>} */ ({});
    for (const x of items || []) { if (!(x.at >= t0 && x.at <= t1) || !/^\d{8}$/.test(x.ags || '') || dayOf(x.at) < week.von || dayOf(x.at) > week.bis) continue; const a = (al[x.ags] ??= {}); a[x.kind] = (a[x.kind] || 0) + 1; }
    // was diese Woche ansteht (ab jetzt 7 Tage), mit Ort und gemessener Wirkung am Ort
    let allEv = /** @type {any[]} */ ([]), evs = /** @type {any[]} */ ([]);
    try { allEv = CX.eventList({ sport: sp, venues: vd, curated: cu?.ereignisse || [], now, pastDays: 0, aheadDays: 7 }).filter(e => (e.endMs ?? 0) >= now); evs = EP.placeEvents(allEv, { sport: sp, venues: vd }); } catch { /* ohne Termine */ }
    const tag = (/** @type {any} */ e) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', ...(e.noTime ? {} : { hour: '2-digit', minute: '2-digit' }), timeZone: ZONE }).format(e.beginn);
    const eff = vd?.wirkung?.orte || {}, out = /** @type {Record<string, any>} */ ({});
    for (const ags of agsList) {
      const fig = W.weekFigures(sum, ags, week); if (!(fig.trips >= W.WEEKLY.minTrips)) continue;
      const said = new Set(); // gemessene Wirkung je Ort nur beim ersten Termin dort
      const mine = evs.filter(e => e.ags.includes(ags)).sort((a, b) => (b.cap || 0) - (a.cap || 0) || a.beginn - b.beginn).slice(0, W.WEEKLY.maxEvents).map(e => ({ titel: String(e.titel).replace(/ \([^)]*Anstoß[^)]*\)$/, ''), ort: e.place, cap: e.cap, tag: tag(e), wirkung: eff[e.key] && !said.has(e.key) && said.add(e.key) ? EP.effectText(eff[e.key][1], (n) => new Intl.NumberFormat('de-DE').format(n)) : null }));
      const b = W.weeklyText({ name: name(ags), week, fig, alarms: al[ags] || {}, events: mine, nextCount: allEv.filter(e => e.ags.includes(ags)).length });
      if (b) out[ags] = { ...b, fahrten: fig.trips, vorwoche: fig.prevTrips, tage: fig.days, jeFahrzeug: fig.perVeh == null ? null : +fig.perVeh.toFixed(2), anbieter: fig.ops.slice(0, 6), alarme: al[ags] || {} };
    }
    await writeFile(file, JSON.stringify({ version: 1, at: now, woche: { key: week.key, kw: week.kw, von: week.von, bis: week.bis }, hinweis: 'Wochenbericht je Gemeinde (lib/pulse-weekly.js): Fahrten aus events/daily-summary.json, Alarme aus auflagen/alarme.json, Termine aus veranstaltungen.json/sport.json/ereignisse.json', gemeinden: out }));
    log(`Wochenbericht KW ${week.kw}: ${Object.keys(out).length} Gemeinden`);
    if (topic) for (const ags of pushTo) { const b = out[ags]; if (b) await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, { method: 'POST', body: b.text, headers: { Title: b.title, Tags: 'calendar', Priority: '2', Click: `${base}?scope=${ags}#stadt` }, signal: AbortSignal.timeout(8000) }).catch(() => {}); }
  } catch (e) { log(`Wochenbericht: ${/** @type {any} */ (e)?.message || e}`); }
}
