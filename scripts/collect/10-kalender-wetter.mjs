// Sammler, Phase „kalender-wetter“ (S3.9: aus scripts/collect.mjs geschnitten; Ablauf und Zeitmessung in scripts/collect.mjs).
// ctx trägt, was Phasen voneinander brauchen; let-Werte stehen nur in ctx, Konstanten und Funktionen werden hier ausgepackt.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as T from '../../lib/pulse-track.js';
import * as E from '../../lib/pulse-econ.js';
import * as CX from '../../lib/pulse-context.js';
import * as TR from '../../lib/pulse-train.js';
import * as WL from '../../lib/pulse-warn-land.js';
import * as UW from '../../lib/pulse-unwetter.js';

export async function run(ctx) {
  const { DATA, fetchJson, log, muniOut, now } = ctx;
  ctx.incidentDocs = incidentDocs;
  ctx.writeIncidents = writeIncidents;
  // Tagtyp-Kalender (calendar.json, Format in lib/pulse-econ.js calendarFromApi): gesetzliche Feiertage und Schulferien je Land aus der
  // OpenHolidays API (ODbL), einmal je Berliner Kalendertag, Zeitraum heute −400 bis +400 Tage (eine Anfrage je Endpunkt; 800 Tage am
  // 02.11.2026 geprüft). Ohne Netz, bei Fehler oder unplausibler Antwort bleibt die alte Datei. CALENDAR_URL leer = aus (Fixture-Test).
  {
    const base = process.env.CALENDAR_URL ?? 'https://openholidaysapi.org', f = path.join(DATA, 'calendar.json'), today = T.dayOf(now);
    let old = null; try { old = existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : null; } catch { old = null; }
    if (base && !(old?.version === 1 && Number.isFinite(Date.parse(old.generatedAt)) && T.dayOf(Date.parse(old.generatedAt)) === today)) {
      const iso = (ms) => new Date(ms).toISOString().slice(0, 10), mid = Date.parse(`${today}T12:00:00Z`);
      const from = iso(mid - 400 * 86400e3), to = iso(mid + 400 * 86400e3), q = `countryIsoCode=DE&languageIsoCode=DE&validFrom=${from}&validTo=${to}`;
      try {
        const [p, s] = await Promise.all([fetchJson(`${base}/PublicHolidays?${q}`, { retry: 0 }), fetchJson(`${base}/SchoolHolidays?${q}`, { retry: 0 })]);
        const cal = p.ok && s.ok ? E.calendarFromApi(p.json, s.json, { from, to, at: now }) : null;
        if (cal) { await writeFile(f, JSON.stringify(cal)); log(`Kalender ${from}–${to}: ${Object.keys(cal.states).length} Länder, ${Object.values(cal.states).reduce((a, x) => a + Object.keys(x).length, 0)} Ausnahmetage`); }
        else log(`Kalender: keine gültige Antwort (Feiertage ${p.ok ? `${(p.json || []).length} Einträge` : p.error || `HTTP ${p.status}`}, Ferien ${s.ok ? `${(s.json || []).length} Einträge` : s.error || `HTTP ${s.status}`}) – ${old ? 'alte Datei bleibt' : 'keine Datei'}`);
      } catch (e) { log(`Kalender: ${e.message} – ${old ? 'alte Datei bleibt' : 'keine Datei'}`); }
    }
  }
  // Umgebungsereignisse (incidents/<Ortstag>.json, lib/pulse-context.js): vorhandene Dateien lesen, ergänzen, schreiben
  const incidentDir = path.join(DATA, 'incidents');
  ctx.incidentDir = incidentDir;
  async function incidentDocs(dayList) {
    const m = new Map();
    for (const d of new Set(dayList)) { const f = path.join(incidentDir, `${d}.json`); try { m.set(d, existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : CX.emptyIncidentDoc(d)); } catch { m.set(d, CX.emptyIncidentDoc(d)); } }
    return m;
  }
  async function writeIncidents(docs) { await mkdir(incidentDir, { recursive: true }); for (const [d, doc] of docs) { doc.updatedAt = new Date(now).toISOString(); await writeFile(path.join(incidentDir, `${d}.json`), JSON.stringify(doc)); } }
  // Wetter-Cache (weather/<UTC-Tag>.json): stündlich Temperatur, Niederschlag, Wind, Sonnenschein je 0,5°-Rasterzelle über den Gemeinden mit
  // Flotte (Schwerpunkt aus den Grenzen), DWD-Beobachtungen über Bright Sky. Zweck: eine Wetterreihe aufbauen, die später ein wetterbereinigtes
  // Modell speist (je früher der Verlauf beginnt, desto früher trägt es). Höchstens einmal je 50 Minuten, gestern und heute (UTC) als Beobachtung, morgen als Vorhersage;
  // bei Fehler bleibt die alte Datei. WEATHER_URL leer = aus (Fixture-Test). Werte außerhalb des plausiblen Bereichs werden null.
  // Seit 6.11.2026: fehlende Tage im Fenster der Prognose (Ortstage der Ereignisdateien, höchstens 23 Tage zurück) werden im selben Abruf nachgeholt
  // (die Reihe begann erst am 3.11., die Tage davor hatten kein Wetter und hielten das Wetter-Gate zu). Im selben Takt die DWD-Warnungen je Zelle
  // (Bright Sky /alerts) → incidents/<Ortstag>.json (lib/pulse-context.js).
  {
    // Länder-Datenstände (scripts/land.mjs): WEATHER_API=openmeteo – Open-Meteo (CC BY 4.0, ohne Schlüssel, nicht kommerziell) statt Bright Sky,
    // gröbere Zellen (WEATHER_CELL, Grad) und seltener (WEATHER_EVERY_MIN), damit alle Länder zusammen unter der freien Abrufmenge bleiben; ohne Warnungen
    const base = process.env.WEATHER_URL ?? 'https://api.brightsky.dev', dir = path.join(DATA, 'weather'), om = process.env.WEATHER_API === 'openmeteo';
    const everyMs = (+process.env.WEATHER_EVERY_MIN || 50) * 60e3, CELL = +process.env.WEATHER_CELL || 0.5;
    const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10), days = [utcDay(now - 86400e3), utcDay(now)], wDays = [...days, utcDay(now + 86400e3)]; // morgen: DWD-Vorhersage (MOSMIX), wird am Folgetag durch Beobachtungen ersetzt
    // Wochenausblick (1.12.2026): Vorhersage bis +WEATHER_AHEAD_DAYS (8 UTC-Tage) für die Prognose der nächsten 7 Ortstage; übermorgen und später höchstens alle 3 Stunden neu.
    // 8 statt 7 seit 2.12.2026: wo der Ortstag dem UTC-Tag voraus ist (Japan ab 15 Uhr UTC, Deutschland ab 23 Uhr), reicht der 7. Ortstag in den 8. UTC-Tag (Japan: Wetter für 10.12. fehlte)
    // geschrieben (je Datei rund 80 KB, sonst neun statt drei Dateien je Abruf im Datenzweig)
    const AHEAD = Math.max(1, +(process.env.WEATHER_AHEAD_DAYS ?? 8)), far = Array.from({ length: AHEAD - 1 }, (_, k) => utcDay(now + (k + 2) * 86400e3)); wDays.push(...far);
    const fileOf = (d) => path.join(dir, `${d}.json`);
    let stale = false;
    for (const d of days) { try { const o = existsSync(fileOf(d)) ? JSON.parse(await readFile(fileOf(d), 'utf8')) : null; if (!o || !(now - Date.parse(o.generatedAt) < everyMs)) stale = true; } catch { stale = true; } }
    const dayFiles = async (d) => (existsSync(d) ? (await readdir(d)).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => f.slice(0, 10)) : []);
    const back = CX.weatherBackfillDays((await dayFiles(path.join(DATA, 'events'))).sort().slice(-21), await dayFiles(dir), utcDay(now));
    if (back.length) { stale = true; wDays.unshift(...back); }
    if (base && stale && ctx.boundaries) {
      const cellOf = (c) => `${(Math.round(c[0] / CELL) * CELL).toFixed(1)}|${(Math.round(c[1] / CELL) * CELL).toFixed(1)}`;
      const cells = new Map(), agsCell = /** @type {Record<string, string>} */ ({});
      for (const [ags, m] of Object.entries(muniOut)) if (m.c && Number.isFinite(m.c[0]) && Number.isFinite(m.c[1]) && Object.values(m.operators || {}).length) { const k = cellOf(m.c); agsCell[ags] = k; if (!cells.has(k)) cells.set(k, m.c); }
      const num = (x, lo, hi, d = 1) => (typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi ? Math.round(x * 10 ** d) / 10 ** d : null);
      try {
        await mkdir(dir, { recursive: true });
        const keys = [...cells.keys()], res = {}; let fails = 0, failWhy = '';
        for (let i = 0; i < keys.length; i += 4) await Promise.all(keys.slice(i, i + 4).map(async (k) => {
          const [lat, lon] = cells.get(k).map(x => Math.round(x * 100) / 100); // Abfrage am Schwerpunkt der ersten Gemeinde der Zelle (Zelle nur zum Zusammenfassen)
          if (om) { // Open-Meteo → Zeilen wie Bright Sky (timestamp, temperature °C, precipitation mm, wind_speed km/h, sunshine min)
            const r = await fetchJson(`${base}/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=temperature_2m,precipitation,wind_speed_10m,sunshine_duration&start_date=${back[0] ?? days[0]}&end_date=${utcDay(now + AHEAD * 86400e3)}&timezone=UTC`, { retry: 0 });
            const hh = r.ok ? r.json?.hourly : null;
            if (!hh) failWhy = r.ok ? 'ohne hourly' : r.error || `HTTP ${r.status}`;
            if (hh && Array.isArray(hh.time)) res[k] = hh.time.map((/** @type {string} */ ts, /** @type {number} */ i) => ({ timestamp: `${ts}:00Z`, temperature: hh.temperature_2m?.[i], precipitation: hh.precipitation?.[i], wind_speed: hh.wind_speed_10m?.[i], sunshine: hh.sunshine_duration?.[i] == null ? null : hh.sunshine_duration[i] / 60 }));
            else fails++;
            return;
          }
          const r = await fetchJson(`${base}/weather?lat=${lat}&lon=${lon}&date=${back[0] ?? days[0]}&last_date=${utcDay(now + (AHEAD + 1) * 86400e3)}&tz=UTC&units=dwd`, { retry: 0 });
          if (r.ok && Array.isArray(r.json?.weather)) res[k] = r.json.weather; else fails++;
        }));
        let wrote = 0;
        for (const d of wDays) {
          const hours = Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00:00Z`), out = {};
          for (const [k, rows] of Object.entries(res)) {
            const by = new Map(rows.map(w => [Date.parse(w.timestamp), w])), col = (f, lo, hi, dg) => hours.map(h => num(by.get(Date.parse(h))?.[f], lo, hi, dg));
            const t = col('temperature', -45, 55), p = col('precipitation', 0, 250), w = col('wind_speed', 0, 250), s = col('sunshine', 0, 60, 0);
            if ([t, p].some(a => a.some(x => x != null))) out[k] = { lat: cells.get(k)[0], lon: cells.get(k)[1], t, p, w, s };
          }
          // Audit DAT-08: die Vorhersage eines Tages (geschrieben vor seinem Beginn, MOSMIX) wird hier durch Beobachtungen ersetzt – vorher als
          // weather-fc/<Tag>.json sichern (letzter Stand vor dem Tag, ohne Wirkung auf die Prognose; Langzeit in train/, siehe lib/pulse-train.js)
          if (far.includes(d) && existsSync(fileOf(d))) { try { const o = JSON.parse(await readFile(fileOf(d), 'utf8')); if (now - Date.parse(o.generatedAt) < 3 * 3600e3) continue; } catch { /* neu schreiben */ } }
          let agsOut = agsCell;
          if (Object.keys(out).length && d <= utcDay(now) && existsSync(fileOf(d))) { try { const old = JSON.parse(await readFile(fileOf(d), 'utf8')), ff = path.join(DATA, 'weather-fc', `${d}.json`); if (TR.isForecastDoc(old) && !existsSync(ff)) { await mkdir(path.dirname(ff), { recursive: true }); await writeFile(ff, JSON.stringify(old)); }
            // Gemeinden, die an diesem Tag Fahrzeuge hatten und jetzt nicht mehr (oder nach neuen Grenzen nicht mehr bestehen), behalten ihr Wetter (30.11.2026):
            // vorher fiel ihr Eintrag beim Neuschreiben von gestern und heute weg, ihre Zeilen galten im Wettertor als „ohne Wetter“ (Länder 32–90 %)
            ({ ags: agsOut } = TR.keepWeatherAgs(old, out, agsCell)); } catch {} }
          if (Object.keys(out).length) { await writeFile(fileOf(d), JSON.stringify({ version: 1, day: d, generatedAt: new Date(now).toISOString(), source: om ? 'Open-Meteo (CC BY 4.0, open-meteo.com)' : 'DWD Open Data via Bright Sky', units: { t: '°C', p: 'mm/h', w: 'km/h', s: 'min/h' }, hours, cells: out, ags: agsOut })); wrote++; }
        }
        log(`Wetter: ${keys.length} Rasterzellen, ${wrote} Tagesdatei(en)${back.length ? ` (nachgeholt: ${back.join(', ')})` : ''}${fails ? `, ${fails} Abrufe ohne Antwort${failWhy ? ` (zuletzt: ${failWhy})` : ''}` : ''}`);
        // DWD-Warnungen je Zelle (Beginn/Ende → Ortsstunden, auch die kommenden); Fehler lassen die Dateien unverändert
        const alerts = {}; let afails = 0; const aUntil = om ? 0 : Date.now() + 45e3; // höchstens 45 s, danach mit dem Stand weiter (Open-Meteo: keine Warnungen)
        for (let i = 0; i < keys.length && Date.now() < aUntil; i += 4) await Promise.all(keys.slice(i, i + 4).map(async (k) => {
          const [lat, lon] = cells.get(k).map(x => Math.round(x * 100) / 100), r = await fetchJson(`${base}/alerts?lat=${lat}&lon=${lon}`, { retry: 0 });
          if (r.ok && Array.isArray(r.json?.alerts)) alerts[k] = r.json.alerts.map(a => ({ status: a.status, severity: a.severity, onset: a.onset, effective: a.effective, expires: a.expires, event_de: a.event_de, event_code: a.event_code })); else afails++;
        }));
        // Unwetter-Einsammeln (11.12.2026, S-7, lib/pulse-unwetter.js): gefährdende Warnungen der nächsten 12 Std. je Gemeinde für Disposition und Alarm
        ctx.storm = UW.stormByAgs(/** @type {any} */ (alerts), agsCell, now); if (ctx.storm.size) log(`Unwetter-Einsammeln: ${ctx.storm.size} Gemeinden mit Sturm-, Glätte-, Schnee- oder Gewitterwarnung in den nächsten ${UW.UNW.aheadH} Std.`);
        if (Object.keys(alerts).length) { const docs = await incidentDocs([T.dayOf(now - 3 * 3600e3), T.dayOf(now), T.dayOf(now + 86400e3), T.dayOf(now + 2 * 86400e3)]), n = CX.addAlerts(docs, alerts, agsCell, now);
          for (const d of docs.values()) d.sources.warn = { at: new Date(now).toISOString(), cells: Object.keys(alerts).length };
          await writeIncidents(docs); log(`Warnungen (DWD): ${Object.values(alerts).reduce((a, l) => a + l.length, 0)} aktiv in ${Object.keys(alerts).length} Zellen, ${n} Gemeinde-Stunden neu${afails ? `, ${afails} Abrufe ohne Antwort` : ''}`); }
      } catch (e) { log(`Wetter: ${e.message} – alte Dateien bleiben`); }
    }
  }
  // Länder (scripts/land.mjs → WARN_LAND): Wetterwarnungen von MeteoAlarm je Lauf (eine Anfrage), Gebiete per Polygon oder NUTS 3 (lib/pulse-warn-land.js)
  const wl = process.env.WARN_LAND, slug = wl ? WL.WARN_LAND.slug[/** @type {keyof typeof WL.WARN_LAND.slug} */ (wl)] : null;
  if (slug && ctx.boundaries) {
    try {
      /** @type {Record<string, [number, number]>} */ const centers = {}; for (const [ags, m] of Object.entries(muniOut)) if (m.c && Number.isFinite(m.c[0]) && Number.isFinite(m.c[1]) && Object.values(m.operators || {}).length) centers[ags] = [m.c[0], m.c[1]];
      // NUTS 3 je Gemeinde: einmal je WARN_LAND.nutsDays, oder wenn Gemeinden dazukommen (Zwischenspeicher, nicht veröffentlicht)
      const nf = ctx.TRACK_DIR ? path.join(ctx.TRACK_DIR, 'nuts3.json') : null; let nuts = null;
      try { nuts = nf && existsSync(nf) ? JSON.parse(await readFile(nf, 'utf8')) : null; } catch { nuts = null; }
      const missing = Object.keys(centers).filter(a => !(a in (nuts?.map || {}))).length;
      if (!nuts || nuts.v !== WL.WARN_LAND.nutsV || now - (nuts.at || 0) > WL.WARN_LAND.nutsDays * 86400e3 || (missing > 0 && now - (nuts.at || 0) > 86400e3)) {
        const g = await fetchJson(process.env.WARN_NUTS_URL || WL.WARN_LAND.nuts);
        if (g.ok && g.json?.features) { const map = WL.nutsOf(centers, g.json, wl); for (const a of Object.keys(centers)) if (!(a in map)) map[a] = null; nuts = { v: WL.WARN_LAND.nutsV, at: now, map, names: WL.nutsNames(g.json, wl) }; if (nf) await writeFile(nf, JSON.stringify(nuts)); }
        else log(`Warnungen: NUTS-Gebiete nicht geladen (${g.error || `HTTP ${g.status}`})`);
      }
      const r = await fetchJson(`${process.env.WARN_URL || WL.WARN_LAND.api}${slug}`);
      if (!r.ok) throw new Error(r.error || `HTTP ${r.status}`);
      const munis = /** @type {Record<string, { name?: string, kreis?: string|null }>} */ ({}); for (const f of ctx.boundaries.features || []) { const p = f.properties || {}; if (p.ags in centers) munis[p.ags] = { name: p.name, kreis: p.kreis || null }; }
      const items = WL.parseMeteoalarm(r.json, now), { alerts, stats } = WL.alertsByAgs(items, centers, Object.fromEntries(Object.entries(nuts?.map || {}).filter(([, v]) => v)), nuts?.names || {}, munis);
      const ids = Object.fromEntries(Object.keys(alerts).map(a => [a, a])), docs = await incidentDocs([T.dayOf(now - 3 * 3600e3), T.dayOf(now), T.dayOf(now + 86400e3), T.dayOf(now + 2 * 86400e3)]), n = CX.addAlerts(docs, alerts, ids, now);
      for (const d of docs.values()) d.sources.warn = { at: new Date(now).toISOString(), src: 'meteoalarm', items: stats.items };
      await writeIncidents(docs);
      log(`Warnungen (MeteoAlarm): ${stats.items} Meldungen, ${stats.byPolygon} per Polygon, ${stats.byNuts} per Schlüssel (NUTS, TERYT), ${stats.byName} per Gebietsname, ${stats.sea} Seegebiete, ${stats.unmapped} ohne Gemeinde mit Flotte; ${Object.keys(alerts).length} Gemeinden, ${n} Gemeinde-Stunden neu`);
    } catch (e) { log(`Warnungen (MeteoAlarm): ${e.message} – übersprungen`); }
  }
}
