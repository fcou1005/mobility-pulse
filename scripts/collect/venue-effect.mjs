// Sammler, Teil der Phase „sport-termine“ (7.12.2026): Wirkung je Veranstaltungsort aus den Zellen der letzten 14 vollständigen Tage
// (lib/pulse-event-places.js venueEffects) → veranstaltungen.json wirkung. Einmal je Tag (Ortszeit); sonst bleibt der letzte Stand.
// Kosten: alle cells/<Tag>/*.json einlesen (Deutschland ≈ 35 MB, ≈ 10 s) – deshalb nur beim ersten Lauf des Tages. VENUE_EFFECT=0 = aus.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as T from '../../lib/pulse-track.js';
import * as CX from '../../lib/pulse-context.js';
import * as EP from '../../lib/pulse-event-places.js';
import * as SL from '../../lib/pulse-sport-land.js';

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
    // stündliche Werte um die Orte (cells-orte/<Tag>.json, seit 8.12.2026, bis 30 Tage): Wirkung stundengenau, wo vorhanden
    const hdir = path.join(DATA, 'cells-orte'), hourly = new Map(), hourlyEnd = new Map(); // hourlyEnd: Fahrtenden (ankunft, seit 8.12.2026)
    if (existsSync(hdir)) for (const f of (await readdir(hdir)).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) < today)) { const d = await readJson(path.join(hdir, f)); if (d?.venues) hourly.set(f.slice(0, 10), d.venues); if (d?.ankunft) hourlyEnd.set(f.slice(0, 10), d.ankunft); }
    if (!names.length && !hourly.size) return prev ?? null;
    const [sport, cu, cal] = await Promise.all([readJson(path.join(DATA, 'sport.json')), readJson(path.join(DATA, 'ereignisse.json')), readJson(path.join(DATA, 'calendar.json'))]);
    const first = [names[0], ...hourly.keys()].filter(Boolean).sort()[0], span = Math.ceil((now - Date.parse(`${first}T00:00:00Z`)) / 86400e3) + 1;
    // Länder: Spiele ohne Uhrzeit (openfootball) zusätzlich, Fenster 12–23 Uhr, nur für die Wirkung am Stadion (8.12.2026)
    const list = [...CX.eventList({ sport, venues: { venues, events }, curated: cu?.ereignisse || [], now, pastDays: span, aheadDays: 0 }), ...SL.dateOnlyEvents(sport, { now, pastDays: span })].filter(e => (e.endMs ?? 0) < now);
    let placed = EP.placeEvents(list, { sport, venues: { venues, events } });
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
    // Spiele ohne Uhrzeit (Länder): Anstoß aus der Spitze der Abreise schätzen, dann Fenster wie mit Uhrzeit (9.12.2026)
    // geeicht (9.12.2026, kickCalib): Abstand Anstoß → Spitze an Spielen mit Uhrzeit, ab KICK.minCalib Spielen; Länder ohne eigene Uhrzeiten nehmen
    // die Eichung aus Deutschland (MEMORY_SEED_DIR = deutscher Datenstand), sonst fest KICK.kickToPeakMin
    // nach Tageszeit (9.12.2026): Nachmittag (tag) und Abend (abend, Anstoß ab KICK.eveningFrom) getrennt, je Band: eigen → eigen gesamt → DE Band → DE gesamt → fest
    const calib = EP.kickCalib(placed, hourly, { holidays }), check = EP.kickBacktest(placed, hourly, { holidays }), cb = { tag: EP.kickCalib(placed, hourly, { holidays, band: 'tag' }), abend: EP.kickCalib(placed, hourly, { holidays, band: 'abend' }) };
    const ok = (/** @type {any} */ c) => c?.[0] >= EP.KICK.minCalib, deA = !ok(cb.tag) || !ok(cb.abend) || !check ? (process.env.MEMORY_SEED_DIR && path.resolve(process.env.MEMORY_SEED_DIR) !== path.resolve(DATA) ? (await readJson(path.join(process.env.MEMORY_SEED_DIR, 'veranstaltungen.json')).catch(() => null))?.wirkung?.anstoss ?? null : null) : null;
    const pick = (/** @type {'tag'|'abend'} */ b) => ok(cb[b]) ? [cb[b][1], 'eigen'] : ok(calib) ? [calib[1], 'eigen'] : ok(deA?.[b]) ? [deA[b][1], 'DE'] : ok(deA?.gemessen) ? [deA.gemessen[1], 'DE'] : [EP.KICK.kickToPeakMin, 'fest'];
    const used = ok(calib) ? [calib[1], 'eigen'] : ok(deA?.gemessen) ? [deA.gemessen[1], 'DE'] : [EP.KICK.kickToPeakMin, 'fest'], band = { tag: pick('tag'), abend: pick('abend') };
    // Hürde (10.12.2026, KICK.minHitShare): geschätzt wird nur, wenn die Prüfung (eigene, sonst die deutsche, wenn deren Eichung gilt) mindestens 70 % der
    // Spiele höchstens 30 min daneben fand; sonst bleibt es beim Fenster 12–23 Uhr. Ohne Prüfung wie bisher (ungeprüft).
    const { gate, pass } = EP.kickGate({ check, de: deA, band });
    // je Ort (10.12.2026, kickBacktestVenues): fällt die eigene Prüfung eines Orts (ab 3 Spielen) unter die Hürde, dort nicht schätzen
    const perVenue = EP.kickBacktestVenues(placed, hourly, { holidays }), skip = new Set(Object.entries(perVenue).filter(([, c]) => c[3] < EP.KICK.minHitShare).map(([k]) => k));
    const est = pass ? EP.estimateKickoffs(placed, hourly, { holidays, beforeMin: CX.SPORT.beforeMin, afterMin: CX.SPORT.afterMin, kickToPeakMin: band.tag[0], eveningMin: band.abend[0], skip }) : { list: placed, n: 0 }; placed = est.list;
    // live (11.12.2026, kickLive): Schätzungen merken, mit nachgelieferter Uhrzeit vergleichen
    const live = EP.kickLive(prev?.anstoss?.live, placed, { today });
    const details = /** @type {any[]} */ ([]), orte = EP.venueEffects(placed, days, { holidays, hourly, details }), namen = /** @type {Record<string, string>} */ ({});
    for (const e of placed) if ((orte[e.key] || skip.has(e.key)) && !namen[e.key]) namen[e.key] = e.place; // skip: Name für den Satz „nicht geschätzt an …“
    // Treffer der Veranstaltungsziele: gemessenes Ergebnis zu den Schätzungen vor dem Termin (auflagen/veranstaltungsziele.json)
    { const zf = path.join(DATA, 'auflagen', 'veranstaltungsziele.json'), zd = await readJson(zf).catch(() => null);
      if (zd?.items?.length) { const items = EP.matchTargets(zd.items, details, today), n = items.filter((x, i) => x.measured && !zd.items[i].measured).length; if (n) { await writeFile(zf, JSON.stringify({ ...zd, items })); log(`Veranstaltungsziele: ${n} Termine abgeglichen`); } } }
    log(`Wirkung je Ort: ${Object.keys(orte).length} Orte aus ${placed.length} Terminen an ${days.length} Tagen, ${hourly.size} Tage stündlich${est.n ? `, ${est.n} Anstoßzeiten geschätzt` : ''}, Abreise-Spitze ${band.tag[0]} min (Nachmittag, ${band.tag[1]}) / ${band.abend[0]} min (Abend, ${band.abend[1]}) nach Anstoß${calib ? `, gemessen an ${calib[0]} Spielen ${calib[2]}–${calib[3]} min` : ''}${check ? `, Prüfung: im Mittel ${check[1]} min daneben, ${Math.round(check[3] * 100)} % ≤ 30 min` : ''}${pass ? '' : `, nicht geschätzt (Hürde ${Math.round(EP.KICK.minHitShare * 100)} %, ${gate?.[1]})`}${skip.size ? `, ${skip.size} von ${Object.keys(perVenue).length} geprüften Orten unter der Hürde` : ''}${live.n ? `, nachgeliefert ${live.n} (im Mittel ${live.mae} min daneben)` : ''}${live.offen.length ? `, ${live.offen.length} Schätzungen warten auf die Uhrzeit` : ''} (${Date.now() - t0} ms)`);
    // Abreisekurve je Ort (8.12.2026): wann nach dem Ende die meisten zusätzlichen Fahrten beginnen und wie lange (nur stündliche Tage)
    const kurven = EP.departureCurves(placed, hourly, { holidays }), anreise = EP.arrivalEffects(placed, hourlyEnd, { holidays, hourly }); // Anreise: Fahrtenden vor Beginn
    for (const e of placed) if (kurven[e.key] && !namen[e.key]) namen[e.key] = e.place;
    // Orte nach Nutzen (8.12.2026): zusätzliche Fahrten je Termin × Termine der nächsten 30 Tage
    let nutzen = {}; try { const up = EP.placeEvents([...CX.eventList({ sport, venues: { venues, events }, curated: cu?.ereignisse || [], now, pastDays: 0, aheadDays: EP.VALUE_DAYS }), ...SL.dateOnlyEvents(sport, { now, pastDays: 0, aheadDays: EP.VALUE_DAYS })].filter(e => e.beginn >= now), { sport, venues: { venues, events } });
      nutzen = EP.venueValue(orte, up); for (const e of up) if (nutzen[e.key] && !namen[e.key]) namen[e.key] = e.place; } catch (e) { log(`Orte nach Nutzen: ${/** @type {any} */ (e)?.message || e}`); }
    return { at: now, day: today, radiusM: EP.PLACES.radiusM, tage: [days[0]?.day ?? null, days[days.length - 1]?.day ?? null], stundenTage: hourly.size, fields: EP.EFFECT_FIELDS, orte, namen,
      kurven, kurveFelder: ['termine', 'spitzeMinNachEnde', 'dauerH', `profil ab Endstunde −${EP.CURVE.before} h`],
      anstoss: { gemessen: calib, tag: cb.tag, abend: cb.abend, genutzt: used, genutztBand: band, pruefung: check, pruefungFelder: ['Spiele', 'Median |Fehler| min', '90 % |Fehler| min', 'Anteil ≤ 30 min'], huerde: { anteil: gate?.[0] ?? null, quelle: gate?.[1] ?? null, ok: pass, mindestens: EP.KICK.minHitShare }, orte: perVenue, ohne: [...skip], live, felder: ['Spiele', 'Median min Anstoß → Spitze der Fahrtbeginne', '25 %', '75 %'], geschaetzt: est.n },
      nutzen, nutzenFelder: [`termine nächste ${EP.VALUE_DAYS} Tage`, 'zusätzliche Fahrten je Termin', 'zusammen'],
      anreise, anreiseFelder: ['termine', `zusätzliche Fahrtenden ${EP.ARRIVAL.beforeH} h vor Beginn bis vor der Endstunde`, `Überhang = Anreise − zusätzliche Fahrtbeginne Endstunde bis +${EP.ARRIVAL.afterH} h`,
        `Profil Fahrtbeginne ab Endstunde −${EP.ARRIVAL.profBefore} h`, `Profil Fahrtenden ab Endstunde −${EP.ARRIVAL.profBefore} h`] };
  } catch (e) { log(`Wirkung je Ort: ${/** @type {any} */ (e)?.message || e}`); return prev ?? null; }
}
