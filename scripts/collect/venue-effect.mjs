// Sammler, Teil der Phase „sport-termine“ (7.12.2026): Wirkung je Veranstaltungsort aus den Zellen der letzten 14 vollständigen Tage
// (lib/pulse-event-places.js venueEffects) → veranstaltungen.json wirkung. Einmal je Tag (Ortszeit); sonst bleibt der letzte Stand.
// Kosten: alle cells/<Tag>/*.json einlesen (Deutschland ≈ 35 MB, ≈ 10 s) – deshalb nur beim ersten Lauf des Tages. VENUE_EFFECT=0 = aus.
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as T from '../../lib/pulse-track.js';
import * as CX from '../../lib/pulse-context.js';
import * as EP from '../../lib/pulse-event-places.js';

const readJson = async (/** @type {string} */ f) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : null);

/**
 * @param {{ DATA: string, now: number, log: (s: string) => void }} ctx
 * @param {{ venues: any[], events: any[], prev: any }} o – Spielorte und Termine, wie sie gleich in veranstaltungen.json stehen; prev = bisherige wirkung
 */
export async function venueEffect(ctx, { venues, events, prev }) {
  const { DATA, now, log } = ctx, today = T.dayOf(now);
  if (process.env.VENUE_EFFECT === '0') return prev ?? null;
  if (prev?.day === today) return prev;
  const t0 = Date.now();
  try {
    const dir = path.join(DATA, 'cells'), names = existsSync(dir) ? (await readdir(dir)).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d < today).sort().slice(-EP.PLACES.days) : [];
    if (!names.length) return prev ?? null;
    const [sport, cu, cal] = await Promise.all([readJson(path.join(DATA, 'sport.json')), readJson(path.join(DATA, 'ereignisse.json')), readJson(path.join(DATA, 'calendar.json'))]);
    const span = Math.ceil((now - Date.parse(`${names[0]}T00:00:00Z`)) / 86400e3) + 1;
    const list = CX.eventList({ sport, venues: { venues, events }, curated: cu?.ereignisse || [], now, pastDays: span, aheadDays: 0 }).filter(e => (e.endMs ?? 0) < now);
    const placed = EP.placeEvents(list, { sport, venues: { venues, events } });
    if (!placed.length) return { at: now, day: today, radiusM: EP.PLACES.radiusM, tage: [names[0], names[names.length - 1]], fields: EP.EFFECT_FIELDS, orte: {}, namen: {} };
    /** @type {Array<{ day: string, munis: any }>} */ const days = [];
    for (const d of names) {
      const munis = {}; let complete = true;
      for (const f of await readdir(path.join(dir, d))) { if (!f.endsWith('.json')) continue; const c = await readJson(path.join(dir, d, f)); if (!c?.published?.complete) complete = false; Object.assign(munis, c?.munis || {}); }
      if (complete) days.push({ day: d, munis });
    }
    // Feiertage, die in mindestens der Hälfte der Länder bzw. Regionen gelten, zählen wie Wochenende
    const st = Object.values(cal?.states || {}), hol = new Map(); for (const s of st) for (const [d, k] of Object.entries(s || {})) if (k === 'H') hol.set(d, (hol.get(d) || 0) + 1);
    const holidays = new Set([...hol].filter(([, n]) => n * 2 >= st.length).map(([d]) => d));
    const orte = EP.venueEffects(placed, days, { holidays }), namen = /** @type {Record<string, string>} */ ({});
    for (const e of placed) if (orte[e.key] && !namen[e.key]) namen[e.key] = e.place;
    log(`Wirkung je Ort: ${Object.keys(orte).length} Orte aus ${placed.length} Terminen an ${days.length} Tagen (${Date.now() - t0} ms)`);
    return { at: now, day: today, radiusM: EP.PLACES.radiusM, tage: [days[0]?.day ?? null, days[days.length - 1]?.day ?? null], fields: EP.EFFECT_FIELDS, orte, namen };
  } catch (e) { log(`Wirkung je Ort: ${/** @type {any} */ (e)?.message || e}`); return prev ?? null; }
}
