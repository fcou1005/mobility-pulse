// Sammler, Phase „sport-termine“ (S3.9: aus scripts/collect.mjs geschnitten; Ablauf und Zeitmessung in scripts/collect.mjs).
// ctx trägt, was Phasen voneinander brauchen; let-Werte stehen nur in ctx, Konstanten und Funktionen werden hier ausgepackt.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as C from '../../lib/pulse-core.js';
import * as T from '../../lib/pulse-track.js';
import * as CX from '../../lib/pulse-context.js';
import * as VS from '../../lib/pulse-venue-scan.js';
import { LAND } from '../../lib/pulse-zone.js';
import { FOOTBALL } from '../../lib/pulse-sport-land.js';
import { runLandSport } from './sport-land.mjs';
import { venueEffect } from './venue-effect.mjs';
import * as EP from '../../lib/pulse-event-places.js';

export async function run(ctx) {
  const { DATA, ROOT, UA, log, munis, now } = ctx;
  // Sport-Ereignisse (lib/pulse-context.js SPORT): Heimspiele 1.–3. Liga aus OpenLigaDB (ODbL), je Liga höchstens alle 6 h abgefragt; Spielorte aus
  // data/sport-spielorte.json → sport.json (kompakte Spiele im Fenster, Einträge wie data/ereignisse.json, Vereine ohne Spielort). In die Prognose
  // (Merkmal event) erst ab aktivAb – gesammelt wird vorher schon. Fällt OpenLigaDB aus, bleiben die zuletzt geholten Spiele. SPORT_URL leer = aus.
  ctx.sportCurated = []; ctx.sportPending = []; ctx.sportFrom = null; // Pending: gesammelt, aber erst ab aktivAb in der Prognose (nur gezählt)
  // Länder mit Ligen in openfootball (GB, ES, FR, IT, NL, PT; 30.11.2026): eigene Quelle, greift ohne Lernphase-Datum (scripts/collect/sport-land.mjs)
  if (LAND !== 'DE' && Object.hasOwn(FOOTBALL.leagues, LAND)) await runLandSport(ctx);
  // Länder ohne offene Spielplan-Quelle (JP, CH, DK, PL …, 9.12.2026): keine Abfrage deutscher Ligen bei OpenLigaDB (bisher je Land 6 Abrufe alle 6 h, ohne Treffer)
  else if (LAND !== 'DE') await writeFile(path.join(DATA, 'sport.json'), JSON.stringify({ version: 1, at: now, source: null, leagues: [], hinweis: 'Für dieses Land gibt es keine offene Spielplan-Quelle ohne Registrierung (openfootball, OpenLigaDB); Sport nur über Veranstaltungsorte.', matches: [], entries: [], fetched: {} }));
  else {
    const base = process.env.SPORT_URL ?? 'https://api.openligadb.de', sf = path.join(DATA, 'sport.json');
    try {
      const venues = JSON.parse(await readFile(process.env.SPORT_VENUES_FILE || path.join(ROOT, 'data', 'sport-spielorte.json'), 'utf8'));
      const prev = existsSync(sf) ? JSON.parse(await readFile(sf, 'utf8')) : null;
      let rows = Array.isArray(prev?.matches) ? prev.matches : []; const fetched = { ...(prev?.fetched || {}) };
      if (base) {
        const season = CX.sportSeason(now);
        for (const lg of CX.SPORT.leagues) {
          if (fetched[lg]?.at && now - fetched[lg].at < CX.SPORT.refreshH * 3600e3 && fetched[lg].season === season) continue;
          const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), 20e3);
          try {
            const r = await fetch(`${base}/getmatchdata/${lg}/${season}`, { headers: { 'User-Agent': UA, accept: 'application/json' }, signal: ctrl.signal });
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            const list = CX.compactMatches(await r.json(), lg);
            rows = [...rows.filter(x => x[1] !== lg), ...list]; fetched[lg] = { at: now, season, n: list.length };
          } catch (e) { fetched[lg] = { ...(fetched[lg] || {}), failedAt: now, error: String(e?.message || e).slice(0, 80) }; log(`Sport ${lg}: ${e?.message || e}`); } finally { clearTimeout(tm); }
        }
      }
      // nur das Fenster behalten, das die Prognose braucht (rückwärts Training und Gedächtnis, vorwärts Ansetzungen der nächsten Wochen)
      rows = rows.filter(x => x[2] >= now - CX.SPORT.pastDays * 86400e3 && x[2] <= now + CX.SPORT.keepAheadDays * 86400e3).sort((a, b) => a[2] - b[2] || String(a[0]).localeCompare(String(b[0])));
      const sp = CX.sportEntries(rows, venues, { now, resolve: CX.placeResolver(ctx.boundaries?.features), base: base || 'https://api.openligadb.de' });
      const activeFrom = Date.parse(venues.aktivAb ?? ''), active = !Number.isFinite(activeFrom) || now >= activeFrom;
      ctx.sportCurated = active ? CX.checkCurated({ ereignisse: sp.entries }).ok : []; ctx.sportPending = active ? [] : CX.checkCurated({ ereignisse: sp.entries }).ok; ctx.sportFrom = venues.aktivAb ?? null;
      await writeFile(sf, JSON.stringify({ version: 1, at: now, source: 'OpenLigaDB (https://www.openligadb.de), Open Database License (ODbL) 1.0', license: 'ODbL-1.0', leagues: CX.SPORT.leagues,
        window: { beforeMin: CX.SPORT.beforeMin, afterMin: CX.SPORT.afterMin, pastDays: CX.SPORT.pastDays, aheadDays: CX.SPORT.aheadDays }, activeFrom: venues.aktivAb ?? null, active, fetched,
        matchFields: ['id', 'liga', 'anstoss_utc_ms', 'heim', 'gast'], matches: rows, entries: sp.entries, unknown: sp.unknown, noAgs: sp.noAgs }));
      if (sp.unknown.length || sp.noAgs.length) log(`Sport: ohne Spielort ${sp.unknown.join(', ') || '–'} · ohne Gemeinde ${sp.noAgs.join(', ') || '–'}`);
      log(`Sport: ${rows.length} Spiele im Fenster, ${sp.entries.length} Heimspiele als Veranstaltung${active ? ' (in der Prognose)' : ` (in der Prognose ab ${venues.aktivAb})`}`);
    } catch (e) { log(`Sport: ${e.message}`); }
  }
  // Veranstaltungen an großen Orten (lib/pulse-context.js VENUES): Orte ab 5.000 Plätzen aus Wikidata (CC0, wöchentlich, Gemeinde über die Grenzen),
  // Termine aus den öffentlichen Programmseiten bzw. ICS-Kalendern der Orte (data/veranstaltungskalender.json; kein Konto, kein Schlüssel; robots.txt
  // wird beachtet; je Lauf höchstens VENUES.perRun Quellen, jede alle 6 h; bis ein Jahr voraus (alles, was die Seiten zeigen), 60 Tage behalten) → veranstaltungen.json (Liste mit Ort,
  // Adresse, Plätzen). In die Prognose wie data/ereignisse.json erst ab veranstaltungenAb. WIKIDATA_URL leer = keine Orte; KALENDER_FILE leer = keine Termine.
  ctx.venueCurated = [];
  {
    const vf = path.join(DATA, 'veranstaltungen.json');
    try {
      const prev = existsSync(vf) ? JSON.parse(await readFile(vf, 'utf8')) : null;
      let venues = Array.isArray(prev?.venues) ? prev.venues : [], venuesAt = prev?.venuesAt ?? null, venuesTriedAt = prev?.venuesTriedAt ?? null, rows = Array.isArray(prev?.events) && prev.version >= 2 ? prev.events : [];
      const fetched = { ...(prev?.version >= 2 ? prev.fetched || {} : {}) }, robots = { ...(prev?.robots || {}) }, V = CX.VENUES, wd = process.env.WIKIDATA_URL ?? 'https://query.wikidata.org/sparql';
      const get = async (url, ms, accept = 'application/json') => { const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), ms); try { return await fetch(url, { headers: { 'User-Agent': UA, accept }, signal: ctrl.signal, redirect: 'follow' }); } finally { clearTimeout(tm); } };
      // Text mit Zeitlimit für Kopf und Inhalt und Größengrenze (6.12.2026: vorher lief das Limit nur bis zu den Kopfzeilen – eine Seite, die den Inhalt
      // nicht zu Ende schickt, hielt den Lauf an)
      const getText = async (/** @type {string} */ url, /** @type {number} */ ms, /** @type {string} */ accept, /** @type {number} */ max = VS.SCAN.maxBytes) => {
        const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), ms);
        try {
          const r = await fetch(url, { headers: { 'User-Agent': UA, accept }, signal: ctrl.signal, redirect: 'follow' }); if (!r.ok) { r.body?.cancel().catch(() => {}); return { ok: false, status: r.status, text: '' }; }
          const dec = new TextDecoder(); let text = '';
          for await (const part of r.body) { text += dec.decode(part, { stream: true }); if (text.length >= max) { ctrl.abort(); break; } }
          return { ok: true, status: r.status, text: text.slice(0, max) };
        } finally { clearTimeout(tm); }
      };
      // Orte je Land (lib/pulse-venue-scan.js venueQuery, 6.12.2026: vorher nur Deutschland); nach einem Fehlschlag erst nach VS.SCAN.venueRetryH Stunden neu
      if (wd && (!venuesAt || now - venuesAt > V.refreshDays * 86400e3) && !(venuesTriedAt && now - venuesTriedAt < VS.SCAN.venueRetryH * 3600e3)) {
        venuesTriedAt = now;
        try {
          const r = await get(`${wd}?format=json&query=${encodeURIComponent(VS.venueQuery(LAND))}`, LAND === 'DE' ? 60e3 : 30e3); if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const list = CX.parseVenues(await r.json());
          if (list.length) { venues = list.map(v => ({ ...v, ags: ctx.index ? C.assignMunicipality(ctx.index, v.lat, v.lon)?.ags ?? null : null })); venuesAt = now; }
        } catch (e) { log(`Veranstaltungsorte (Wikidata): ${e?.message || e}`); }
      }
      const kf = process.env.KALENDER_FILE ?? path.join(ROOT, 'data', 'veranstaltungskalender.json');
      // je Land (7.12.2026): Einträge mit land = ISO-Code gelten im Lauf dieses Lands, ohne land in Deutschland; im Ausland nur mit ort (ein Ort je Seite)
      const srcs = kf && existsSync(kf) ? (JSON.parse(await readFile(kf, 'utf8')).quellen || []).filter(q => q?.url && (q.ort || (q.orte && LAND === 'DE')) && (q.land || 'DE') === LAND).map(q => ({ ...q, id: q.id || q.url, art: q.art === 'ics' ? 'ics' : 'seite' })) : [];
      const due = srcs.filter(q => !(now - (fetched[q.id]?.at || 0) < V.refreshH * 3600e3)).slice(0, V.perRun), t0 = Date.now(), lines = [];
      for (const q of due) {
        if (Date.now() - t0 > 60e3) break;
        const u = new URL(q.url), host = u.origin;
        try {
          if (!robots[host] || now - robots[host].at > 7 * 86400e3) { let txt = ''; try { const r = await getText(`${host}/robots.txt`, 10e3, 'text/plain', 20e3); if (r.ok) txt = r.text; } catch { /* ohne robots.txt: erlaubt */ } robots[host] = { at: now, txt }; }
          if (!CX.robotsAllowed(robots[host].txt, u.pathname + u.search)) { fetched[q.id] = { at: now, error: 'robots.txt verbietet den Abruf' }; lines.push(`${q.name || host}: robots.txt`); continue; }
          const r = await getText(q.url, 20e3, q.art === 'ics' ? 'text/calendar' : 'text/html', V.maxBytes); if (!r.ok) throw new Error(`HTTP ${r.status}`);
          // Ausland: Regeln des Scanners (schema.org, ICS, <time>, Datum als Text in 14 Sprachen) statt der deutschen Datumserkennung
          const body = r.text, vq = venues.find(v => v.id === q.ort), got = LAND === 'DE' || !vq ? CX.calendarRows(body, q)
            : VS.autoRows(q.art === 'ics' ? VS.icsItems(body, T.dayOf(now)) : VS.pageItems(body, q.url, { today: T.dayOf(now), stadium: /stadion|stadium/i.test(vq.types || '') }).items, vq, q.id, { now, ix: VS.placeIndex(venues) });
          // Neues ersetzt Gespeichertes dieser Quelle für die Zukunft (verschobene, abgesagte Termine verschwinden); Begonnenes bleibt, auch wenn die
          // Seite es schon entfernt hat. Neu aufgenommen wird ab heute 0 Uhr (Ortszeit), damit Termine von heute ohne Uhrzeit oder mehrtägige (Zeile
          // je Tag um 0 Uhr) beim ersten Abruf am Tag nicht fehlen; Neues steht vorn und gewinnt bei gleichem Ort und Beginn (Abgleich unten).
          const dayStart = CX.berlinUtc(T.dayOf(now), 0, 0);
          rows = [...got.filter(x => x[2] >= dayStart), ...rows.filter(x => !(String(x[0]).startsWith(`${q.id}|`) && x[2] >= now))];
          fetched[q.id] = { at: now, n: got.length }; lines.push(`${q.name || host} ${got.length}`);
        } catch (e) { fetched[q.id] = { ...(fetched[q.id] || {}), at: now, error: String(e?.message || e).slice(0, 80) }; lines.push(`${q.name || host}: ${e?.message || e}`); }
        await new Promise(res => setTimeout(res, 500));
      }
      if (lines.length) log(`Veranstaltungskalender: ${lines.join(' · ')}`);
      // Scanner (lib/pulse-venue-scan.js, 6.12.2026): Orte ohne gepflegten Kalender über ihre eigene Webseite (schema.org, ICS, <time>), in allen Ländern
      const auto = { ...(prev?.auto || {}) }, slines = [];
      if (wd && process.env.VENUE_SCAN !== '0') { // WIKIDATA_URL leer (Tests, LAND_WIKIDATA leer) = auch kein Scanner
        const skip = new Set(srcs.flatMap(q => [q.ort, ...Object.values(q.orte || {})]).filter(Boolean)), s0 = Date.now(), budget = LAND === 'DE' ? VS.SCAN.budgetMsDE : VS.SCAN.budgetMs;
        const io = { now, ix: VS.placeIndex(venues), left: () => budget - (Date.now() - s0),
          allowed: async (url) => { const u = new URL(url), host = u.origin; if (!robots[host] || now - robots[host].at > 7 * 86400e3) { let txt = ''; try { const r = await getText(`${host}/robots.txt`, Math.max(1000, Math.min(5e3, io.left())), 'text/plain', 20e3); if (r.ok) txt = r.text; } catch { /* ohne robots.txt: erlaubt */ } robots[host] = { at: now, txt }; } return CX.robotsAllowed(robots[host].txt, u.pathname + u.search); },
          fetchText: (url, accept) => getText(url, Math.max(1000, Math.min(VS.SCAN.timeoutMs, io.left())), accept) };
        for (const v of VS.dueVenues(venues, auto, { now, munis, skip }).slice(0, LAND === 'DE' ? VS.SCAN.perRunDE : VS.SCAN.perRun)) {
          if (io.left() <= 0) break;
          let res; try { res = await VS.scanVenue(v, auto[v.id], io); } catch (e) { res = { state: { at: now, n: 0, err: String(e?.message || e).slice(0, 80) }, rows: [] }; }
          const id = `auto:${v.id}`;
          auto[v.id] = res.state;
          if (res.rows.length || res.read) { const dayStart = CX.berlinUtc(T.dayOf(now), 0, 0); rows = [...res.rows.filter(x => x[2] >= dayStart), ...rows.filter(x => !(String(x[0]).startsWith(`${id}|`) && x[2] >= now))]; }
          slines.push(`${v.name} ${res.state.n || res.state.err}`);
        }
        for (const k of Object.keys(auto)) if (!venues.some(v => v.id === k)) delete auto[k]; // Ort nicht mehr in Wikidata: Stand weg
      }
      if (slines.length) log(`Veranstaltungs-Scanner: ${slines.join(' · ')}`);
      // Programmseiten, die der Workflow „Termine“ mit Chromium gelesen hat (termine.json → orte[LAND], VS.wfRows), alle VS.WF.refreshH Stunden
      let wfAt = prev?.wfAt ?? null; const wf = { ...(prev?.wf || {}) }, orteUrl = process.env.ORTE_URL ?? `https://raw.githubusercontent.com/${process.env.GITHUB_REPOSITORY || 'fcou1005/mobility-pulse'}/termine/termine.json`;
      if (wd && orteUrl && (!wfAt || now - wfAt > VS.WF.refreshH * 3600e3)) {
        wfAt = now;
        try {
          const r = await getText(orteUrl, 60e3, 'application/json', 40e6); if (!r.ok) throw new Error(`HTTP ${r.status}`);
          const o = JSON.parse(r.text)?.orte?.[LAND]?.venues || {}, got = VS.wfRows(o, venues, auto, { now, ix: VS.placeIndex(venues) }), ids = new Set(Object.keys(o).map(k => `wf:${k}|`));
          rows = [...got, ...rows.filter(x => !([...ids].some(p => String(x[0]).startsWith(p)) && x[2] >= now))];
          for (const k of Object.keys(wf)) if (!o[k]) delete wf[k];
          for (const [k, x] of Object.entries(o)) wf[k] = { at: x.at, url: x.url || null, how: x.how || null, n: got.filter(r => r[3] === k).length, ...(x.err ? { err: x.err } : {}) };
          log(`Veranstaltungs-Workflow (Chromium): ${Object.keys(o).length} Orte, ${got.length} Termine übernommen`);
        } catch (e) { log(`Veranstaltungs-Workflow: ${e?.message || e}`); }
      }
      // Fenster; je Ort und Beginn nur eine Zeile
      const seen = new Set(); rows = rows.filter(r => r[2] >= now - V.pastDays * 86400e3 && r[2] <= now + V.aheadDays * 86400e3).sort((a, b) => a[2] - b[2] || String(a[3]).localeCompare(String(b[3]))).filter(r => { const k = `${r[3]}|${r[2]}`; if (seen.has(k)) return false; seen.add(k); return true; });
      // Wirkung je Ort (7.12.2026): Fahrtbeginne ≤ 500 m um den Ort im Fenster gegen Tage ohne Termin, einmal je Tag (scripts/collect/venue-effect.mjs);
      // seit 8.12.2026 bestimmt sie das Merkmal je Termin (EP.effectClass): ohne messbare Wirkung keins, stadionartig wie ein Heimspiel
      const wirkung = await venueEffect(ctx, { venues, events: rows, prev: prev?.wirkung ?? null });
      const vidOf = new Map(rows.map(r => [r[0], r[3]])), clsOf = (/** @type {any} */ e) => EP.effectClass(wirkung?.orte?.[vidOf.get(e.id)]), cls = { none: 0, big: 0 };
      const ventries = CX.venueEntries(rows, venues, { now }).flatMap(e => { const c = clsOf(e); if (c === 'none') { cls.none++; return []; } if (c === 'big') { cls.big++; return [{ ...e, art: 'veranstaltung-gross' }]; } return [e]; });
      ctx.venueCurated = CX.checkCurated({ ereignisse: ventries }).ok;
      if (cls.none || cls.big) log(`Veranstaltungen nach gemessener Wirkung: ${cls.big} wie Heimspiel, ${cls.none} ohne Merkmal`);
      const covered = venues.filter(v => v.ags && munis.has(v.ags));
      const autoQ = venues.filter(v => auto[v.id]).map(v => { const s = auto[v.id]; return { id: `auto:${v.id}`, name: v.name, url: s.url || v.web, art: s.how === 'ics' ? 'ics' : 'seite', auto: true, at: s.at, n: s.n, ...(s.err ? { error: s.err } : {}) }; });
      const wfQ = venues.filter(v => wf[v.id] && !(auto[v.id]?.n > 0)).map(v => { const s = wf[v.id]; return { id: `wf:${v.id}`, name: v.name, url: s.url || v.web, art: s.how === 'ics' ? 'ics' : 'seite', auto: true, dargestellt: true, at: s.at, n: s.n, ...(s.err && !s.n ? { error: s.err } : {}) }; });
      await writeFile(vf, JSON.stringify({ version: 2, at: now, sources: { orte: `Wikidata (CC0 1.0): Bauwerke ${LAND === 'DE' ? 'in Deutschland' : `im Land ${LAND}`} mit Kapazität (P1083) ab ${V.minCap} Plätzen`, termine: `${LAND === 'DE' ? 'öffentliche Programmseiten und Kalender der Orte (data/veranstaltungskalender.json) und ' : ''}die eigenen Webseiten der Orte (Scanner: schema.org-Events, ICS, Terminkarten), je Termin mit Link; robots.txt beachtet` },
        venuesAt, venuesTriedAt, venueFields: 'id (Wikidata), name, cap (Plätze), lat, lon, web, addr, types, ags', venues, quellen: [...srcs.map(q => ({ id: q.id, name: q.name || null, url: q.url, art: q.art, ...(fetched[q.id] || {}) })), ...autoQ, ...wfQ], fetched, auto, wf, wfAt, robots,
        eventFields: ['id', 'name', 'beginn_utc_ms', 'ort', 'art', 'genre', 'url', 'ohneZeit (0 = mit Uhrzeit, 1 = mehrtägig, 2 = ohne Uhrzeit)'], events: rows, entries: ctx.venueCurated.length, ...(wirkung ? { wirkung } : {}) }));
      log(`Veranstaltungsorte: ${venues.length} (${covered.length} in Gemeinden mit Sharing-Daten), ${srcs.length} Kalender, Scanner ${autoQ.filter(q => q.n > 0).length} von ${autoQ.length} Orten mit Terminen, Workflow ${wfQ.filter(q => q.n > 0).length}, ${rows.length} Termine, ${ctx.venueCurated.length} für die Prognose`);
    } catch (e) { log(`Veranstaltungen: ${e?.message || e}`); }
  }
}
