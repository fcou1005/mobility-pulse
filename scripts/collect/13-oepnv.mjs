// Sammler, Phase „oepnv“ (S3.9: aus scripts/collect.mjs geschnitten; Ablauf und Zeitmessung in scripts/collect.mjs).
// ctx trägt, was Phasen voneinander brauchen; let-Werte stehen nur in ctx, Konstanten und Funktionen werden hier ausgepackt.
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as C from '../../lib/pulse-core.js';
import * as T from '../../lib/pulse-track.js';
import * as OE from '../../lib/pulse-oepnv.js';
import * as NZ from '../../lib/pulse-oepnv-netz.js';
import * as LN from '../../lib/pulse-oepnv-linien.js';
import * as PG from '../../lib/pulse-oepnv-prog.js';
import * as GB from '../../lib/pulse-oepnv-gebiet.js';
import * as CX from '../../lib/pulse-context.js';
import * as PL from '../../lib/pulse-oepnv-plan.js';
import * as AB from '../../lib/pulse-oepnv-abfahrt.js';
import * as AN from '../../lib/pulse-oepnv-ankunft.js';
import * as EI from '../../lib/pulse-oepnv-einschr.js';
import * as SG from '../../lib/pulse-oepnv-abschnitt.js';
import * as UM from '../../lib/pulse-oepnv-umstieg.js';
import { lueRun } from './luecken.mjs';
import { fpwRun } from './fpw.mjs';
import { wxLookup } from '../../lib/pulse-forecast-select.js';
import { Readable, pipeline } from 'node:stream';
import { StringDecoder } from 'node:string_decoder';
import * as SV from '../../lib/pulse-schema.js';
import * as RTC from '../../lib/pulse-oepnv-rt.js';
import { gzipSync, gunzipSync, inflateRawSync, createInflateRaw } from 'node:zlib';

export async function run(ctx) {
  const { DATA, UA, incidentDocs, log, now, writeIncidents } = ctx;
  // ÖPNV-Störungen (lib/pulse-oepnv.js; gtfs.de: Echtzeit CC BY-SA 4.0, Haltestellen CC BY 4.0): je Lauf ein Abruf des Echtzeit-Stroms (~11 MB gzip),
  // Halte je Gemeinde und Ortsstunde → incidents/<Tag>.json ags[].ptN/ptSkip/ptLate/pt. Haltestellen → Gemeinde aus stops.txt des freien statischen
  // Feeds: nur dieser Eintrag wird per Range geladen (~12 MB statt 264 MB), neu gebaut, wenn sich der Feed ändert (Prüfung höchstens alle 20 h),
  // gespeichert in oepnv/haltestellen.json.gz. Nur gesammelt (nicht in CTX_KEYS). OEPNV=0 = aus (Fixture-Test), OEPNV_URL/OEPNV_STATIC_URL überschreiben.
  if (process.env.OEPNV !== '0' && ctx.index) {
    // Mehrere Netze je Land (1.12.2026, Frankreich: Bordeaux, Tours …): OEPNV_FEEDS = [{ id, rt, static, headers, source, license }] (scripts/land.mjs aus
    // lib/pulse-land.js OEPNV_LAND[cc].feeds). Je Netz eigene Zwischenstände (Dateinamen mit -<id>), die Gemeinden der Netze sind getrennt; index.json
    // sammelt die Städte aller Netze, wirkung.json rechnet über alle (gleiche incidents). Ohne OEPNV_FEEDS ein Netz wie bisher (Deutschland: gtfs.de).
    let feeds = null; try { feeds = process.env.OEPNV_FEEDS ? JSON.parse(process.env.OEPNV_FEEDS) : null; } catch { feeds = null; }
    if (!Array.isArray(feeds) || !feeds.length) { let h0 = {}; try { h0 = JSON.parse(process.env.OEPNV_RT_HEADERS || '{}'); } catch { h0 = {}; } feeds = [{ id: '', rt: process.env.OEPNV_URL || OE.OEPNV.rtUrl, static: process.env.OEPNV_STATIC_URL || OE.OEPNV.staticUrl, headers: h0, source: process.env.OEPNV_SOURCE || '', license: process.env.OEPNV_LICENSE || '' }]; }
    const multi = feeds.length > 1, allCities = {}, attrs = /** @type {string[]} */ ([]); if (multi) ctx.ptNow = {};
    for (const feed of feeds) { // ---------- je Netz ----------
    const sfx = feed.id ? `-${String(feed.id).replace(/[^\w-]/g, '')}` : '';
    const t0 = Date.now(), dir = path.join(DATA, 'oepnv'), ixFile = path.join(dir, `haltestellen${sfx}.json.gz`);
    // Länder (scripts/land.mjs): eigene Quelle und Lizenz statt gtfs.de
    const ptSrc = feed.source || '', ptLic = feed.license || NZ.NETZ_LICENSE, ptAttr = ptSrc ? `Echtzeit, Fahrplan und Haltestellen: ${ptSrc}` : NZ.NETZ_ATTRIBUTION; attrs.push(ptAttr);
    // Fahrt → Linie (trips.txt, lib/pulse-oepnv-linien.js): rund 25 MB, liegt nur im Zwischenspeicher des Sammlers
    const tripFile = ctx.TRACK_DIR ? path.join(ctx.TRACK_DIR, `oepnv-fahrten${sfx}.bin.gz`) : null;
    // Fahrplan für die Live-Karte (lib/pulse-oepnv-plan.js, 20.11.2026): Fahrten an Stationen mit Flotte über PL.PLAN.days Tage, nur im Zwischenspeicher;
    // gebaut, wenn der Feed neu ist, der Stationsindex neu gebaut wird oder die Tage auslaufen. OEPNV_PLAN=0 = aus
    const planFile = ctx.TRACK_DIR && process.env.OEPNV_PLAN !== '0' ? path.join(ctx.TRACK_DIR, `oepnv-fahrplan${sfx}.bin.gz`) : null, planMetaFile = planFile ? planFile.replace(/\.bin\.gz$/, '.json') : null;
    let planMeta = null; if (planMetaFile && existsSync(planMetaFile)) { try { planMeta = JSON.parse(await readFile(planMetaFile, 'utf8')); } catch { planMeta = null; } }
    const getBuf = async (url, { method = 'GET', headers = {}, ms = 90e3 } = {}) => {
      const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), ms);
      try { const r = await fetch(url, { method, headers: { 'user-agent': UA, ...headers }, signal: ctrl.signal }); return { r, buf: method === 'HEAD' ? null : new Uint8Array(await r.arrayBuffer()) }; } finally { clearTimeout(timer); }
    };
    try {
      let ix = null; if (existsSync(ixFile)) { try { ix = JSON.parse(gunzipSync(await readFile(ixFile)).toString('utf8')); } catch { ix = null; } }
      let keep = null; try { keep = new Set(JSON.parse(await readFile(path.join(DATA, 'boundaries-active.json'), 'utf8')).features.map(f => f.properties?.ags).filter(Boolean)); } catch { /* ohne Liste: alle Gemeinden */ }
      // Stationen (Name, Lage) nur für Gemeinden mit Flotte: kommt eine dazu, wird der Index neu gebaut
      // Fahrplan fällig (fehlt, andere Fassung, Tage laufen aus, anderer Stationsindex); nach einem Fehlschlag frühestens nach checkEveryH wieder
      const planNeed = !!planFile && !(planMeta?.failedAt && now - planMeta.failedAt < OE.OEPNV.checkEveryH * 3600e3) && (PL.planStale(planMeta, now) || !existsSync(planFile) || planMeta?.ixBuilt !== ix?.builtAt);
      // neue Gemeinden mit Flotte: erst keepRebuildH nach dem letzten Bau neu bauen (sie kommen und gehen je Lauf); gebaut wird für die alten und neuen zusammen
      const newKeep = keep && Array.isArray(ix?.kept) ? [...keep].filter(g => !ix.kept.includes(g)) : [], keptOk = !keep || (Array.isArray(ix?.kept) && (!newKeep.length || now - Date.parse(ix.builtAt || 0) < OE.OEPNV.keepRebuildH * 3600e3));
      const why = !ix ? 'kein Index' : ix.version !== OE.OEPNV.version ? 'neue Fassung' : !keptOk ? `${newKeep.length} Gemeinden neu mit Flotte` : !!tripFile && !existsSync(tripFile) && ix.trips !== 'failed' ? 'Fahrten-Tabelle fehlt' : planNeed ? 'Fahrplan fällig' : null, rebuild = !!why;
      const keepIx = keep && Array.isArray(ix?.kept) ? new Set([...keep, ...ix.kept]) : keep; // Index für bisherige und neue Gemeinden (fällt eine weg, bleiben ihre Stationen)
      const stale = rebuild || !(now - Date.parse(ix.checkedAt || 0) < OE.OEPNV.checkEveryH * 3600e3);
      if (stale) {
        const url = feed.static;
        let { r: h } = await getBuf(url, { method: 'HEAD', ms: 30e3 }), len = +h.headers.get('content-length');
        // HEAD ohne Länge (Roma Mobilità, 28.11.2026): Größe aus dem Teilabruf des ersten Bytes (Content-Range …/Gesamt)
        if (h.ok && !(len > 0)) { const g = await fetch(url, { headers: { 'user-agent': UA, range: 'bytes=0-0' }, signal: AbortSignal.timeout(30e3) }); await g.body?.cancel().catch(() => {}); const m = /\/(\d+)$/.exec(g.headers.get('content-range') || ''); if (g.status === 206 && m) { h = g; len = +m[1]; } }
        const stand = { lastModified: h.headers.get('last-modified'), etag: h.headers.get('etag') };
        // Netze mit id (OEPNV_FEEDS): ohne HEAD-Länge oder ohne Teilabruf den Feed am Stück laden (bis OE.OEPNV.fullMax); Deutschland bleibt beim Teilabruf
        const canWhole = !!feed.id; let whole = null;
        if ((!h.ok || !(len > 0)) && !canWhole) throw new Error(`statischer Feed: HTTP ${h.status}`);
        if (!rebuild && (!canWhole || (h.ok && (stand.etag || stand.lastModified))) && ix.etag === stand.etag && ix.lastModified === stand.lastModified) ix.checkedAt = new Date(now).toISOString();
        else {
          let tailAt = Math.max(0, len - 65536), tr = null, tail = null;
          if (h.ok && len > 0) ({ r: tr, buf: tail } = await getBuf(url, { headers: { range: `bytes=${tailAt}-${len - 1}` } }));
          if (tr?.status !== 206) {
            if (!canWhole) throw new Error(`statischer Feed: kein Teilabruf (HTTP ${tr?.status}) – ganzer Feed wird nicht geladen`);
            const { r: fr, buf: fb } = await getBuf(url, { ms: 180e3 }); if (!fr.ok) throw new Error(`statischer Feed: HTTP ${fr.status}`);
            if (fb.length > OE.OEPNV.fullMax) throw new Error(`statischer Feed: ${(fb.length / 1e6).toFixed(0)} MB, zu groß für den Abruf am Stück`);
            whole = Buffer.from(fb); len = whole.length; tailAt = Math.max(0, len - 65536); tail = whole.subarray(tailAt);
          }
          const entries = OE.zipEntries(tail, tailAt);
          const memberBuf = async (name, must, maxSize = 4e9) => { const e = entries.find(x => x.name === name); if (!e) { if (must) throw new Error(`${name} fehlt im Feed`); return null; }
            if (e.size > maxSize) throw new Error(`${name} hat ${(e.size / 1e6).toFixed(0)} MB, zu groß`);
            if (whole) { const start = OE.zipDataStart(whole.subarray(e.at, e.at + 30), e.at), comp = whole.subarray(start, start + e.csize); return e.method === 8 ? inflateRawSync(comp) : Buffer.from(comp); }
            const { buf: head } = await getBuf(url, { headers: { range: `bytes=${e.at}-${e.at + 29}` } }), start = OE.zipDataStart(head, e.at);
            const { r: dr, buf: comp } = await getBuf(url, { headers: { range: `bytes=${start}-${start + e.csize - 1}` }, ms: 180e3 });
            if (dr.status !== 206 || comp.length !== e.csize) throw new Error(`${name} unvollständig (${comp.length} von ${e.csize} Bytes)`);
            return e.method === 8 ? inflateRawSync(comp) : Buffer.from(comp); };
          const member = async (name, must) => (await memberBuf(name, must))?.toString('utf8') ?? null;
          // große Einträge (stop_times.txt, rund 37 Mio. Zeilen) zeilenweise entpacken, ohne sie ganz in den Speicher zu legen
          const memberLines = async (name, onLine) => { const e = entries.find(x => x.name === name); if (!e) throw new Error(`${name} fehlt im Feed`);
            if (whole) { for (const l of (await memberBuf(name, true)).toString('utf8').split('\n')) if (l) onLine(l.replace(/\r$/, '')); return; }
            const { buf: head } = await getBuf(url, { headers: { range: `bytes=${e.at}-${e.at + 29}` } }), start = OE.zipDataStart(head, e.at), ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 900e3);
            try { const r = await fetch(url, { headers: { 'user-agent': UA, range: `bytes=${start}-${start + e.csize - 1}` }, signal: ctrl.signal }); if (r.status !== 206 || !r.body) throw new Error(`${name}: kein Teilabruf (HTTP ${r.status})`);
              const src = Readable.fromWeb(/** @type {any} */ (r.body)), z = e.method === 8 ? createInflateRaw() : null, out = z || src; if (z) pipeline(src, z, (err) => { if (err) z.destroy(err); });
              const dec = new StringDecoder('utf8'); let carry = '';
              for await (const chunk of out) { const s = carry + dec.write(chunk); let p = 0, i; while ((i = s.indexOf('\n', p)) >= 0) { onLine(i > p && s.charCodeAt(i - 1) === 13 ? s.slice(p, i - 1) : s.slice(p, i)); p = i + 1; } carry = s.slice(p); }
              carry += dec.end(); if (carry) onLine(carry.replace(/\r$/, '')); } finally { clearTimeout(timer); } };
          const text = await member('stops.txt', true);
          const si = OE.stopIndex(text, (lat, lon) => C.assignMunicipality(ctx.index, lat, lon)?.ags ?? null, keepIx);
          // Linien (Name, Art) für die Karte: fehlt die Datei oder scheitert der Abruf, bleiben die Fahrzeuge ohne Liniennamen
          let routes = {}; try { const rt = await member('routes.txt', false); if (rt) routes = OE.routeIndex(rt); } catch (e) { log(`ÖPNV-Linien: ${e.message} – ohne Liniennamen`); }
          let tripsState = tripFile ? 'failed' : 'off', tb = null;
          if (tripFile && Object.keys(routes).length) try { const tt0 = Date.now(); tb = await memberBuf('trips.txt', false, 700e6); if (tb) { const tt = LN.tripTable(tb, routes), gz = gzipSync(LN.packTrips(tt), { level: 6 }); await mkdir(path.dirname(tripFile), { recursive: true }); await writeFile(tripFile, gz); tripsState = 'ok'; log(`ÖPNV-Fahrten: ${tt.n} von ${tt.lines} Fahrten mit Linie (${tt.routes.length} Einträge Linie × Ziel, ${tt.headsigns} Fahrten mit Ziel), Tabelle ${(gz.length / 1e6).toFixed(1)} MB in ${((Date.now() - tt0) / 1000).toFixed(1)} s`); } } catch (e) { log(`ÖPNV-Fahrten: ${e.message} – Fahrzeuge ohne Liniennamen bis zum nächsten Fahrplan`); }
          if (planFile && tb) try {
            // erst als gescheitert vermerken: bricht der Lauf beim Bauen ab (Speicher, Zeit), versucht der nächste es nicht sofort wieder
            if (planMetaFile) await writeFile(planMetaFile, JSON.stringify({ v: PL.PLAN.version, failedAt: now, error: 'Bau abgebrochen' }));
            const tp0 = Date.now(), day0 = T.dayOf(now - 86400e3), masks = PL.serviceMasks(await memberBuf('calendar.txt', false), await memberBuf('calendar_dates.txt', false), day0);
            const tr = PL.planTrips(tb, routes, masks), sc = PL.stopTimesCollector(tr, OE.stationLookup(si)); tb = null;
            await memberLines('stop_times.txt', (l) => sc.add(l));
            const g = sc.finish(), table = PL.buildPlan(tr, g, { day0, builtAt: now, feed: stand.lastModified }), gz = gzipSync(PL.packPlan(table), { level: 6 });
            await mkdir(path.dirname(planFile), { recursive: true }); await writeFile(planFile, gz);
            planMeta = { v: PL.PLAN.version, day0, days: table.days, builtAt: now, ixBuilt: new Date(now).toISOString(), feed: stand.lastModified, services: masks.size, trips: table.trips, patterns: table.patterns, rows: g.rows, used: g.used, bytes: gz.length, tripRows: tr.count.rows, noSvc: tr.count.noSvc, noRoute: tr.count.noRoute };
            if (tr.count.noRoute > tr.count.rows / 2) log(`ÖPNV-Fahrplan-Prüfung: ${tr.count.noRoute} von ${tr.count.rows} Fahrten ohne Linie (${Object.keys(routes).length} Linien in routes.txt), z. B. route_id ${JSON.stringify(tr.count.probe)} gegen ${JSON.stringify(Object.keys(routes).slice(0, 2))}`);
            log(`ÖPNV-Fahrplan: ${table.trips} Fahrten an Stationen mit Flotte in ${table.patterns} Mustern (${g.used} von ${g.rows} Halten, ${masks.size} Dienste ab ${day0} für ${table.days} Tage), ${(gz.length / 1e6).toFixed(1)} MB in ${((Date.now() - tp0) / 1000).toFixed(1)} s`);
          } catch (e) { planMeta = { v: PL.PLAN.version, failedAt: now, error: String(e.message).slice(0, 200) }; log(`ÖPNV-Fahrplan: ${e.message} – Karte nur mit Echtzeit`); }
          if (planMetaFile && planMeta) await writeFile(planMetaFile, JSON.stringify(planMeta));
          ix = { version: OE.OEPNV.version, trips: tripsState, builtAt: new Date(now).toISOString(), checkedAt: new Date(now).toISOString(), ...stand, source: url, license: ptSrc || 'CC BY 4.0 (gtfs.de, Germany Full free)', rows: si.rows, stops: si.stops, mapped: si.mapped, ags: si.ags, id: si.id, a: si.a, s: si.s, st: si.st, routes, kept: keepIx ? [...keepIx].sort() : null };
          log(`ÖPNV-Haltestellen: ${si.mapped} von ${si.stops} Halten (${si.rows} Zeilen) ${si.ags.length} Gemeinden zugeordnet, ${si.st.id.length} Stationen in Gemeinden mit Flotte, ${Object.keys(routes).length} Linien, Feed ${stand.lastModified || '?'}, Anlass: ${why || 'neuer Feed'} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
        }
        await mkdir(dir, { recursive: true }); await writeFile(ixFile, gzipSync(JSON.stringify(ix), { level: 9 }));
      }
      const rtHeaders = feed.headers || {}; // Länder: z. B. ET-Client-Name für Entur
      const t1 = Date.now(), { r: rr, buf } = await getBuf(feed.rt, { headers: { 'accept-encoding': 'gzip', ...rtHeaders }, ms: 120e3 });
      if (!rr.ok) throw new Error(`Echtzeit: HTTP ${rr.status}`);
      if (buf.length > OE.OEPNV.maxBytes) throw new Error(`Echtzeit: ${(buf.length / 1e6).toFixed(0)} MB, zu groß`);
      let routeOf = null; if (tripFile && existsSync(tripFile)) try { routeOf = LN.tripLookup(gunzipSync(await readFile(tripFile))).of; } catch (e) { log(`ÖPNV-Fahrten: ${e.message} – Tabelle wird neu gebaut`); await rm(tripFile, { force: true }); }
      let plan = null; if (planFile && planMeta?.ixBuilt === ix.builtAt && existsSync(planFile)) try { plan = PL.planView(PL.unpackPlan(gunzipSync(await readFile(planFile)))); } catch (e) { log(`ÖPNV-Fahrplan: ${e.message} – Tabelle wird neu gebaut`); await rm(planFile, { force: true }); }
      const stLk = OE.stationLookup(ix), counter = NZ.stationCounter(stLk, ix.st?.id || []), paths = NZ.pathCollector(stLk, ix, now, { routeOf, plan }), lines = LN.lineCounter(stLk, ix, now, { routeOf, backH: OE.OEPNV.backH }), recent = LN.recentCounter(stLk, now);
      const timeOf = plan ? PL.scheduleTimes(plan, stLk) : null; // Strom nur mit Verspätungen (gtfs.de seit 22.11.2026): Zeit aus dem Fahrplan
      // Zustand des Netzes und Geschäftsgebiet vor der Zählung (27.11.2026): Halte je Gemeinde-Stunde zusätzlich nur an Haltestellen im Gebiet
      // (Alarm, Störungswirkung, ÖPNV-Merkmale der Prognose). Gebiet = bediente Zellen der letzten GB.GEBIET.days Ortstage vor heute (19.11.2026),
      // einmal je Tag gelesen (Zwischenstand in st.gebiet)
      const stFile = ctx.TRACK_DIR ? path.join(ctx.TRACK_DIR, `oepnv-netz${sfx}.json.gz`) : path.join(dir, `zustand${sfx}.json.gz`);
      let st = null; try { st = existsSync(stFile) ? JSON.parse(gunzipSync(await readFile(stFile)).toString('utf8')) : null; } catch { st = null; }
      if (st?.v !== NZ.NETZ.version) st = NZ.emptyNetzState();
      const gDays = Array.from({ length: GB.GEBIET.days }, (_, i) => T.dayOf(now - (GB.GEBIET.days - i) * 86400e3));
      if (st.gebiet?.key !== gDays.join()) {
        try {
          const gDocs = []; for (const d of gDays) { const dd = path.join(DATA, 'cells', d); if (!existsSync(dd)) continue; for (const f of (await readdir(dd)).filter(x => /^[A-Z]{2}\.json$/.test(x))) { try { gDocs.push(JSON.parse(await readFile(path.join(dd, f), 'utf8'))); } catch { /* Tag unvollständig */ } } }
          st.gebiet = { key: gDays.join(), days: new Set(gDocs.map(d => d.day)).size, served: Object.fromEntries([...GB.servedFrom(gDocs)].map(([a, c]) => [a, [...c]])) };
        } catch (e) { log(`ÖPNV-Geschäftsgebiet: ${e.message} – Stand vom Vortag`); }
      }
      const served = new Map(Object.entries(st.gebiet?.served || {}).map(([a, c]) => [a, new Set(/** @type {string[]} */ (c))])), areaAgs = GB.areaAgs(served), inArea = GB.stopAreaLookup(ix, served);
      // Abfahrts-Prognose (11.12.2026, ÖPNV-1): Halte seit dem letzten Lauf (höchstens 40 Min.) für die Selbstprüfung gegen die Datei des vorigen Laufs
      // v 2 (11.12.): Selbstprüfung einmal neu, die ersten zwei Läufe rechneten die laufende Stunde mit dem Tagesmittel
      if (st.abf?.v !== 2) st.abf = { v: 2, at: null, days: {} }; const stAgs = OE.stopLookup(ix), abfCol = LN.abfCollector(stLk, ix, { routeOf, from: Math.max(st.abf.at ?? 0, now - 40 * 60e3), to: now, agsLk: stAgs }); // V-2: Abdeckung über alle Halte
      // Ankunfts-Prognose (11.12.2026, ÖPNV-2): Änderung der Verspätung entlang der Fahrt, Paare seit dem letzten Lauf (höchstens 40 Min.)
      if (st.ank?.v !== AN.ANK.version) st.ank = AN.emptyAnk(); const ankCol = AN.ankCollector(stLk, ix, { routeOf, from: Math.max(st.ank.at ?? 0, now - 40 * 60e3), to: now });
      // Wo entsteht Verspätung (11.12.2026, ÖPNV-4): Zuwachs je Abschnitt, Zustand in eigener Datei des Zwischenspeichers
      const segFile = ctx.TRACK_DIR ? path.join(ctx.TRACK_DIR, `oepnv-abschnitte${sfx}.json.gz`) : null; let segSt = null; try { segSt = segFile && existsSync(segFile) ? JSON.parse(gunzipSync(await readFile(segFile)).toString('utf8')) : null; } catch { segSt = null; }
      if (segSt?.v !== SG.ABS.version) segSt = SG.emptySeg(); const segCol = SG.segCollector(stLk, ix, { routeOf, from: Math.max(segSt.at ?? 0, now - 40 * 60e3), to: now });
      const { by, cancel, stats } = OE.ptCounts(buf, stAgs, now, { keep, timeOf, inArea, onStop: (s, t, sk, d) => { counter.onStop(s, t, sk, d); recent.onStop(s, t, sk, d); }, onTrip: (id, rid, canc, stu, date) => { paths.onTrip(id, rid, canc, stu, date); lines.onTrip(id, rid, canc, stu); abfCol.onTrip(id, rid, canc, stu); ankCol.onTrip(id, rid, canc, stu); segCol.onTrip(id, rid, canc, stu); } });
      paths.planPass();
      // alle Tage laden, die addPt berührt (Fenster der Halte, ganz ausgefallene Fahrten gestern bis morgen), sonst überschriebe ein leeres Dokument die Datei
      const docs = await incidentDocs([T.dayOf(now - OE.OEPNV.backH * 3600e3), T.dayOf(now - 86400e3), T.dayOf(now - 12 * 3600e3), T.dayOf(now), T.dayOf(now + 86400e3)]);
      // W-2: Vorwoche derselben Tage – Stunden mit weniger als 30 % der Echtzeit-Halte gelten nicht als gestört (Datenlücke, nicht Störung)
      const wk = (/** @type {string} */ d) => new Date(Date.parse(`${d}T12:00:00Z`) - 7 * 86400e3).toISOString().slice(0, 10), prevDocs = await incidentDocs([...docs.keys()].map(wk));
      const w = OE.addPt(docs, by, cancel, { areaAgs, prevWeek: (d) => prevDocs.get(wk(d)) });
      if (w.gaps) log(`ÖPNV: ${w.gaps} Stunden mit Datenlücke nicht als gestört gezählt (unter ${OE.PT_GAP.share * 100} % der Echtzeit-Halte der Vorwoche)`);
      const src = { at: new Date(now).toISOString(), feedAt: stats.ts ? new Date(stats.ts).toISOString() : null, bytes: buf.length, ms: Date.now() - t1, trips: stats.trips, stops: stats.stops, matched: stats.matched, unmatched: stats.unmatched, noTime: stats.noTime, fromPlan: stats.fromPlan, inWindow: stats.inWindow, ags: stats.ags, flagged: w.flagged, cancelTrips: stats.cancelTrips, cancelAgs: stats.cancelAgs, stopsFeed: ix.lastModified || null };
      docs.get(T.dayOf(now)).sources.pt = src;
      await writeIncidents(docs);
      log(`ÖPNV (${ptSrc ? ptSrc.split(' (')[0] : 'gtfs.de'}): ${stats.trips} Fahrten, ${stats.stops} Halte, ${stats.matched} zugeordnet (${stats.unmatched} ohne Haltestelle${stats.fromPlan ? `, ${stats.fromPlan} mit Zeit aus Fahrplan + Verspätung` : ''}${stats.noTime ? `, ${stats.noTime} ohne Zeit` : ''}), ${stats.inWindow} in den letzten ${OE.OEPNV.backH} h in ${stats.ags} Gemeinden mit Flotte, ${w.flagged} Gemeinde-Stunden gestört, ${stats.cancelTrips} ganz ausgefallene Fahrten in ${stats.cancelAgs} Gemeinden (ohne Uhrzeit, je Tag), ${(buf.length / 1e6).toFixed(1)} MB in ${((Date.now() - t1) / 1000).toFixed(1)} s`);
      if (stats.stops > 1000 && !stats.matched) log(`ÖPNV-Echtzeit: keiner der ${stats.stops} Halte hat eine Zeit${plan ? '' : ' und kein Fahrplan geladen'} – Strom geändert? Karte und Pünktlichkeit nur nach Fahrplan`);
      // ---------- Reiter ÖPNV (lib/pulse-oepnv-netz.js): Halte je Station, geschätzte Fahrzeugwege, Wirkung auf Sharing ----------
      try {
        const t2 = Date.now();
        const mc = NZ.mergeCounts(st, counter.result(), now); st.lines ||= NZ.emptyNetzState(); const ml = NZ.mergeCounts(st.lines, lines.result(), now); await writeFile(stFile, gzipSync(JSON.stringify(st)));
        const today = T.dayOf(now), totals = NZ.stationTotals(st, today), byAgs = NZ.stationsByAgs(ix), pr = paths.result();
        // F28: Verspätungsprognose aus bis zu PG.PTP.days Tagen (Ortstage vor heute plus heute)
        const daysP = Array.from({ length: PG.PTP.days + 1 }, (_, i) => T.dayOf(now - (PG.PTP.days - i) * 86400e3)), histP = await incidentDocs(daysP); let progN = 0;
        const days8 = daysP.slice(-8), hist = new Map(/** @type {Array<[string, any]>} */ (days8.filter(d => histP.has(d)).map(d => [d, histP.get(d)]))), lineBy = LN.lineRows(NZ.stationTotals(st.lines, today)), hot = LN.hotspots(ix, recent.result());
        let series = null; try { series = JSON.parse(await readFile(path.join(DATA, 'forecast', 'series.json'), 'utf8')); } catch { series = null; }
        let calendar = null; try { calendar = JSON.parse(await readFile(path.join(DATA, 'calendar.json'), 'utf8')); } catch { calendar = null; } // PTP v 3: Feiertage, Schulferien je Land
        // PTP v 3: Lage aller Städte (Niveau, Regen) aus den Resten der letzten Tage, gelernt ohne Vorgriff (PG.learnAdj); Regen aus weather/<Tag>.json (beobachtet, ab Abruf Vorhersage)
        const wxDocs = []; for (const d of [...daysP, T.dayOf(now + 86400e3)]) { try { wxDocs.push(JSON.parse(await readFile(path.join(DATA, 'weather', `${d}.json`), 'utf8'))); } catch { /* Tag ohne Wetter */ } }
        const wxP = wxLookup(wxDocs), optOf = (ags) => ({ ...PG.PTP, typeOf: PG.typeOfFor(ags, calendar), rainOf: (d, h) => wxP(ags, d, h)?.[2] ?? null });
        const resRows = []; for (const [ags] of byAgs) { const cd = PG.cityDays(histP, ags); if (cd.size >= 3) for (const r of PG.residualRows(cd, today, optOf(ags))) resRows.push(r); }
        const adjP = PG.learnAdj(resRows, today), adjNow = adjP.get(today);
        const ptNow = {}, hNow = T.hourOf(now - 3600e3), dNow = T.dayOf(now - 3600e3); // letzte volle Ortsstunde je Gemeinde für die Alarme (Phase alarme)
        const einNext = /** @type {Record<string, any[][]>} */ ({}), tomorrowS = T.dayOf(now + 86400e3); // ÖPNV-6b: Tage mit Einschränkung heute und morgen (Feed, Sharing-Prognose)
        const liveDir = path.join(dir, 'live'); await mkdir(liveDir, { recursive: true });
        let gebietN = 0, abfN = 0, ankN = 0, einN = 0; const ankRun = AN.mergeAnk(st.ank, ankCol.result(), now), ankNat = AN.ankNational(st.ank);
        const segN = SG.mergeSeg(segSt, segCol.result(), now), segIx = { idx: new Map(ix.st.id.map((/** @type {string} */ id, /** @type {number} */ q) => [id, q])), st: ix.st }; let segDocs = 0; if (segFile) await writeFile(segFile, gzipSync(JSON.stringify(segSt)));
        // Anschluss-Hotspots (12.12.2026, N-5): Paare von Halten verschiedener Linien je Station aus den Halten mit Verspätung seit dem letzten Lauf
        const umsFile = ctx.TRACK_DIR ? path.join(ctx.TRACK_DIR, `oepnv-umstieg${sfx}.json.gz`) : null; let umsSt = null, umsN = 0, umsDocs = 0;
        try { umsSt = umsFile && existsSync(umsFile) ? JSON.parse(gunzipSync(await readFile(umsFile)).toString('utf8')) : null; } catch { umsSt = null; }
        if (umsSt?.v !== UM.UMS.version) umsSt = UM.emptyUms();
        try { const add = new Map(); for (const [g, ev] of abfCol.result()) add.set(g, UM.pairsOf(ev)); umsN = UM.mergeUms(umsSt, add, now); if (umsFile) await writeFile(umsFile, gzipSync(JSON.stringify(umsSt))); } catch (e) { log(`ÖPNV-Anschlüsse: ${/** @type {any} */ (e).message}`); }
        // Angekündigte Einschränkungen (11.12.2026, ÖPNV-6): Fahrten je Gemeinde, Linie und Tag aus dem Fahrplan des Zwischenspeichers
        let einC = null, einNat = new Set(); try { einC = plan ? EI.planDayCounts(plan.P, (q) => ix.ags[ix.st.a[q]]) : null; if (einC) einNat = EI.einNational(einC, plan.P.day0); } catch (e) { log(`ÖPNV-Einschränkungen: ${e.message}`); }
        // Taktlücken je Haltestelle (11.12.2026, ÖPNV-9): Lücken aus dem Fahrplan, Sharing in der Lücke aus diesem Lauf
        const lueOf = await lueRun(ctx, { plan, ix, skip: einNat, now, sfx }).catch((e) => { log(`ÖPNV-Taktlücken: ${e.message}`); return () => null; });
        // Fahrplan-Abdeckung (13.12.2026, V-2): Echtzeit-Fahrten, die der Fahrplan kennt oder nicht; unter PLANCOV.gap fehlt ein Verbund im Fahrplan
        if (plan) for (const [g, cv] of abfCol.cover()) RTC.rtAdd(st.planCov ||= {}, g, today, cv[0], cv[1]);
        /** @type {Map<string, any>} */ const planOf = new Map(), planGap = new Map(); for (const g of Object.keys(st.planCov || {})) { const d = RTC.planDoc(st.planCov[g], today); if (d) { planOf.set(g, d); if (d.luecke) planGap.set(g, { art: 'fahrplan', anteil: d.anteil }); } }
        // V-2b: Echtzeit-Halte heute gegen denselben Wochentag der Vorwoche (fehlt ein Verbund in Fahrplan und Echtzeit, sieht die Abdeckung oben nichts)
        /** @type {Map<string, any>} */ const dropOf = new Map(); { const dPrev = T.dayOf(now - 3600e3 - 7 * 86400e3), A = histP.get(dNow)?.ags || {}, B = histP.get(dPrev)?.ags || {};
          for (const g of new Set([...Object.keys(A), ...Object.keys(B)])) { const d = RTC.rtDrop(A[g]?.ptN, B[g]?.ptN, hNow); if (d) { dropOf.set(g, d); if (d.luecke && !planGap.has(g)) planGap.set(g, { art: 'vorwoche', anteil: d.anteil }); } }
          const nm = (/** @type {string} */ g) => ctx.latest?.municipalities?.[g]?.name || g, dl = [...dropOf].filter(([, d]) => d.luecke).sort((x, y) => x[1].anteil - y[1].anteil);
          log(`ÖPNV-Echtzeit gegen Vorwoche (bis ${hNow} Uhr): ${dropOf.size} Gemeinden verglichen, ${dl.length} unter ${RTC.RTDROP.gap * 100} %${dl.length ? `: ${dl.slice(0, 8).map(([g, d]) => `${nm(g)} ${Math.round(d.anteil * 100)} %`).join(', ')}` : ''}`); }
        { const nm = (/** @type {string} */ g) => ctx.latest?.municipalities?.[g]?.name || g, gl = [...planGap].sort((x, y) => x[1] - y[1]);
          log(`ÖPNV-Fahrplan-Abdeckung: ${planOf.size} Gemeinden bewertet, ${gl.length} mit Lücke (unter ${RTC.PLANCOV.gap * 100} % der Echtzeit-Fahrten im Fahrplan)${gl.length ? `: ${gl.slice(0, 8).map(([g, v]) => `${nm(g)} ${Math.round(v * 100)} %`).join(', ')}` : ''}, ${[...planOf.values()].filter(d => d.schwach && !d.luecke).length} schwach (unter ${RTC.PLANCOV.weak * 100} %)`); }
        // Fahrplanwechsel-Vergleich (12.12.2026, N-3): neue, entfallene und geänderte Linien je Gemeinde, gemerkt über den Wechsel hinaus
        const fpwOf = await fpwRun(ctx, { einC, day0: plan?.P?.day0 ?? null, skip: einNat, today, sfx, gaps: planGap, stops: plan ? (want) => EI.einStops(plan.P, ix, want, 6) : undefined, seen: new Map([...abfCol.result()].map(([g, ev]) => [g, new Set(ev.map((/** @type {any[]} */ e) => e[0]).filter(Boolean))])) }).catch((e) => { log(`ÖPNV-Fahrplanwechsel: ${e.message}`); return () => null; });
        // Einschränkungen je Gemeinde vorab (12.12.2026, N-2): Halte der eingeschränkten Linien und des Ersatzverkehrs heute und morgen für die Disposition
        const einBy = new Map(); try { if (einC) { const want = new Map(); for (const [g, lines] of einC) { const e = EI.einschraenkungen(lines, plan.P.day0, today, einNat, calendar ? PG.typeOfFor(g, calendar) : undefined); if (!e) continue; einBy.set(g, e);
          for (const r of e.tage) if (r[0] <= T.dayOf(now + 86400e3) && (r[1] >= 0.05 || r[3] > 0)) { const w = want.get(g) || new Set(); for (const k of lines.keys()) { const nm = k.split('|')[0]; if (r[2].includes(nm) || (r[3] > 0 && EI.EIN.sev.test(nm))) w.add(k); } want.set(g, w); } }
          const hs = EI.einStops(plan.P, ix, want); for (const [g, h] of hs) for (const r of einBy.get(g).tage) if (r[0] <= T.dayOf(now + 86400e3) && (r[1] >= 0.05 || r[3] > 0)) r[4] = h; } } catch (e) { log(`ÖPNV-Einschränkungen (Halte): ${/** @type {any} */ (e).message}`); }
        const cities = {}; let files = 0, vehicles = 0;
        // Zeit je Teil der Schleife (12.12.2026, N-11: die Schleife brauchte 78 von 92 s der Phase)
        const tm = /** @type {Record<string, number>} */ ({}), tt = (/** @type {string} */ k, /** @type {() => any} */ fn) => { const t0 = performance.now(); try { return fn(); } finally { tm[k] = (tm[k] || 0) + performance.now() - t0; } };
        for (const [ags, qs] of byAgs) {
          const rows = tt('stationen', () => NZ.stationRows(ix, qs, totals)), hours = tt('stunden', () => NZ.hoursOf(hist, ags, days8)), trips = pr.by.get(ags) || [];
          if (!rows.length && !hours.days.length && !trips.length) continue;
          const lr = lineBy.get(ags) || [], profile = series ? tt('tagesgang', () => LN.dayProfile(hist, series, ags, { today })) : null;
          const prognose = tt('prognose', () => PG.cityOutlook(histP, ags, now, lr, { ...optOf(ags), adj: adjP })); if (prognose) progN++;
          const gebiet = tt('gebiet', () => GB.gebietOf(rows, served.get(ags), st.gebiet?.days ?? 0)); if (gebiet) gebietN++;
          // Selbstprüfung der Abfahrts-Prognose: Modell aus der Datei des vorigen Laufs (vor dem Überschreiben), nur wenn Halte gemeldet wurden
          const t1 = performance.now(), abfEv = abfCol.result().get(ags); if (abfEv?.length) { try { const prevDoc = JSON.parse(await readFile(path.join(dir, `${ags}.json`), 'utf8')); const add = AB.abfEvalRun(AB.abfModel(prevDoc), abfEv); if (add.length) { st.abf.days[ags] = AB.mergeAbfEval(st.abf.days[ags], add); abfN += abfEv.length; } } catch { /* erste Datei der Gemeinde */ } } tm.abfahrt = (tm.abfahrt || 0) + performance.now() - t1;
          const ankunft = tt('ankunft', () => AN.ankDoc(st.ank, ankNat, ags, lr.map(r => r[1]))); if (ankunft) ankN++;
          const abschnitte = segFile ? tt('abschnitte', () => SG.segDoc(segSt, ags, segIx)) : null; if (abschnitte) segDocs++;
          const anschluss = tt('anschluss', () => UM.umsDoc(umsSt, ags, new Map(rows.map((/** @type {any[]} */ r) => [r[1], [r[2], r[3]]])))); if (anschluss) umsDocs++;
          const einschraenkungen = einBy.get(ags) ?? null; if (einschraenkungen?.rows.length || einschraenkungen?.sev.length) einN++; { const tg = (einschraenkungen?.tage || []).filter((/** @type {any[]} */ r) => r[0] <= tomorrowS); if (tg.length) einNext[ags] = tg; }
          const aN = tt('gebiet', () => CX.ptArea(hist.get(dNow), ags)); const pwN = histP.get(wk(dNow))?.ags?.[ags]?.ptN?.[hNow] || 0, gapNow = pwN >= OE.PT_GAP.minPrev && (hist.get(dNow)?.ags?.[ags]?.ptN?.[hNow] || 0) < OE.PT_GAP.share * pwN; // W-2
          if (aN && aN.n[hNow] >= NZ.NETZ.minHourN && !gapNow) ptNow[ags] = { day: dNow, hour: hNow, n: aN.n[hNow], skip: aN.skip[hNow] || 0, late: aN.late[hNow] || 0, flag: aN.flag[hNow] ? 1 : 0 }; // Alarm: nur Haltestellen im Gebiet
          const nPlan = trips.filter(r => r[7] === 'fahrplan').length; if (plan) RTC.rtAdd(st.rtCov ||= {}, ags, today, trips.length - nPlan, nPlan); const echtzeit = RTC.rtDoc(st.rtCov?.[ags]), fahrplan = planOf.get(ags) ?? null, rueckgang = dropOf.get(ags) ?? null; // Q-2, V-2, V-2b
          const lue = tt('luecken', () => lueOf(ags)), t2 = performance.now();
          await writeFile(path.join(dir, `${ags}.json`), JSON.stringify(SV.withSchema('oepnv', { ags, at: now, feedAt: stats.ts ?? null, license: ptLic, attribution: ptAttr, halfLifeDays: NZ.NETZ.halfLifeDays, days: Math.round(NZ.netzDays(st, now) * 100) / 100, stations: qs.length, fields: NZ.STATION_FIELDS, rows, hours, abfahrt: { eval: AB.abfSummary(st.abf.days[ags]), k: AB.ABF.k, stationExp: AB.ABF.stationExp }, ankunft, einschraenkungen, abschnitte, anschluss, luecken: lue, echtzeit, fahrplan, rueckgang, fahrplanwechsel: fpwOf(ags), lines: { fields: LN.LINE_FIELDS, rows: lr }, profile, jetzt: { windowH: LN.JETZT.windowH, minN: LN.JETZT.minN, fields: LN.JETZT_FIELDS, rows: hot.get(ags) || [] }, prognose, gebiet })));
          await writeFile(path.join(liveDir, `${ags}.json`), JSON.stringify(SV.withSchema('oepnv', { ags, at: now, feedAt: stats.ts ?? null, aheadMin: NZ.NETZ.aheadMin, license: ptLic, attribution: ptAttr, fields: NZ.LIVE_FIELDS, ...NZ.liveRows(trips, ix), ausfall: NZ.cancelDoc(pr.cancel.get(ags)) })));
          tm.schreiben = (tm.schreiben || 0) + performance.now() - t2;
          const td = hours.days.at(-1) === today ? hours.days.length - 1 : -1, sum = (a) => (td < 0 ? 0 : a[td].reduce((x, y) => x + y, 0));
          cities[ags] = [rows.length, sum(hours.n), sum(hours.skip), sum(hours.late), trips.length - nPlan, nPlan, ...(echtzeit || fahrplan ? [echtzeit?.anteil ?? null, ...(fahrplan ? [fahrplan.anteil] : [])] : [])]; files++; vehicles += trips.length;
        }
        log(`ÖPNV-Zeiten der Gemeinde-Schleife (s): ${Object.entries(tm).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}`).join(', ')}`);
        log(`ÖPNV-Geschäftsgebiet: ${gebietN} Gemeinden mit bedienten Zellen (${st.gebiet?.days ?? 0} Tage), ${[...inArea.values()].filter(v => !v).length} von ${inArea.size} Halten dieser Gemeinden draußen`);
        for (const S of [st.rtCov, st.planCov]) for (const g of Object.keys(S || {})) if (!(S[g]?.at(-1)?.[0] >= T.dayOf(now - RTC.RT.keepDays * 86400e3))) delete S[g];
        st.abf.at = now; for (const g of Object.keys(st.abf.days)) if (!(st.abf.days[g]?.at(-1)?.[0] >= T.dayOf(now - AB.ABF.keepDays * 86400e3))) delete st.abf.days[g];
        log(`ÖPNV-Anschlüsse: ${umsN} Umstiegspaare eingerechnet, ${Object.keys(umsSt.k).length} Stationen im Zustand, ${umsDocs} Gemeinden mit Liste`);
        log(`ÖPNV-Abschnitte (wo Verspätung entsteht): ${segN} Abschnitts-Fahrten eingerechnet, ${Object.keys(segSt.k).length} Abschnitte im Zustand, ${segDocs} Gemeinden mit Liste`);
        log(`ÖPNV-Einschränkungen: ${einC ? `${einN} Gemeinden mit eingeschränkten Linien oder Ersatzverkehr in den Fahrplantagen ab heute${einNat.size ? `, bundesweit ohne Vergleich: ${[...einNat].map(d => new Date(Date.parse(`${plan.P.day0}T12:00:00Z`) + d * 86400e3).toISOString().slice(5, 10)).join(', ')}` : ''}` : 'kein Fahrplan im Zwischenspeicher'}`);
        log(`ÖPNV-Ankunfts-Prognose: ${ankRun.pairs} Paare eingerechnet, ${ankRun.checked} vorher geprüft, ${ankN} Gemeinden mit Tabelle, ${Object.keys(st.ank.cells).length} mit eigenen Paaren`);
        log(`ÖPNV-Abfahrts-Prognose: ${abfN} Halte seit dem letzten Lauf geprüft, ${Object.keys(st.abf.days).length} Gemeinden mit Selbstprüfung`);
        log(`ÖPNV-Verspätungsprognose: ${progN} Gemeinden (Tage ${[...histP.values()].filter(d => Object.keys(d?.ags || {}).length).length}${adjNow ? `, Lage ${(adjNow.lvl * 100).toFixed(2)} pp, Regen +${(adjNow.rain * 100).toFixed(2)} pp aus ${adjNow.n} Stunden` : ', Lage noch ohne Grundlage'})`);
        // Wirkung auf Sharing: Prognose-Reihen des vorigen Laufs (forecast/series.json) gegen die Störungs-Stunden
        ctx.ptNow = multi ? { ...(ctx.ptNow || {}), ...ptNow } : ptNow; ctx.einNext = multi ? { ...(ctx.einNext || {}), ...einNext } : einNext; ctx.fpwAll = { ...(multi ? ctx.fpwAll || {} : {}), .../** @type {any} */ (fpwOf).all };
        const { daily, ...eff } = series ? NZ.ptEffect(hist, series, { today }) : { daily: {}, rule: null, pooled: null, cities: [] };
        // passives Lernen: Tageswerte je Stadt über das 8-Tage-Fenster hinaus im Zustand, Schätzung für alle Städte (Kandidat „stoerung“ der Prognose)
        // seit 27.11.2026 nur gestörte Stunden an Haltestellen im Geschäftsgebiet: das Gelernte davor (alle Haltestellen) fällt einmal weg (learnV 2)
        if (st.learnV !== 2) { st.learn = null; st.learnV = 2; }
        // W-3: ÖPNV-Datenlage für die Deutschland-Ansicht – Gemeinden mit Fahrplanlücke (V-2) oder eingebrochener Echtzeit (V-2b), seit wann (2 Tage Nachlauf)
        const datenlage = RTC.gapRows(st.gapSince ||= {}, planOf, dropOf, today).filter(r => cities[r[0]]); // nur Städte mit eigener Datei (Liste, Knopf)
        st.learn = NZ.mergeDaily(st.learn, daily, today); await writeFile(stFile, gzipSync(JSON.stringify(st)));
        const learn = NZ.learnEffects(st.learn);
        await writeFile(path.join(dir, 'wirkung.json'), JSON.stringify(SV.withSchema('oepnv', { at: now, days: days8, ...eff, learn })));
        await writeFile(path.join(dir, 'index.json'), JSON.stringify(SV.withSchema('oepnv', { at: now, datenlage, feedAt: stats.ts ?? null, license: multi ? [...new Set(feeds.map(f => f.license).filter(Boolean))].join('; ') : ptLic, attribution: multi ? attrs.join('; ') : ptAttr, ...(multi ? { feeds: feeds.map(f => f.id) } : {}), aheadMin: NZ.NETZ.aheadMin, days: Math.round(NZ.netzDays(st, now) * 100) / 100, trips: pr.trips, withRoute: pr.withRoute, plan: plan ? { builtAt: planMeta.builtAt, feed: planMeta.feed ?? null, trips: pr.planTrips, merged: pr.merged, tabelle: ['services', 'tripRows', 'noSvc', 'noRoute', 'trips', 'patterns', 'rows', 'used'].map(k => planMeta[k] ?? null) } : null, fields: ['stationen', 'halte_heute', 'ausgefallen_heute', 'verspaetet_heute', 'fahrzeuge', 'fahrzeuge_fahrplan'], cities: Object.assign(allCities, cities) })));
        log(`ÖPNV-Netz: ${files} Gemeinden, ${mc.stations} Stationen in der Summe (${mc.open} Blöcke offen, ${mc.closed} geschlossen), ${pr.trips} Fahrzeugwege (${pr.withRoute} mit Linie, ${pr.skipped} mit ausgefallenen Halten, ${pr.merged} mit Weg aus dem Fahrplan), ${plan ? `${pr.planTrips} nach Fahrplan ohne Echtzeit (${pr.planDup} als doppelt erkannt)` : 'ohne Fahrplan'}, ${pr.canceled} Fahrten ganz ausgefallen, ${ml.stations} Linien in der Summe, ${[...hot.values()].reduce((s, l) => s + l.length, 0)} Stationen jetzt gestört in ${hot.size} Gemeinden, ${vehicles} Einträge je Gemeinde, Wirkung ${eff.pooled ? `${(eff.pooled.effect * 100).toFixed(1)} % (${eff.pooled.cityDays} Stadt-Tage)` : '–'}, gelernt ${Object.keys(learn.cities).length} Städte aus ${learn.pooled.cityDays} Stadt-Tagen seit ${learn.since}, ${Date.now() - t2} ms`);
      } catch (e) { log(`ÖPNV-Netz: ${e.message} – übersprungen`); }
    } catch (e) { log(`ÖPNV${feed.id ? ` ${feed.id}` : ''}: ${e.message} – übersprungen`); }
    } // je Netz
  }
  // Momentaufnahmen (nur Zugangs-Quellen)
  for (const f of await readdir(path.join(DATA, 'snapshot')).catch(() => [])) if (f.endsWith('.json')) await rm(path.join(DATA, 'snapshot', f));
  for (const snap of ctx.snapshots) await writeFile(path.join(DATA, 'snapshot', `${snap.id.replace(/[^\w.-]+/g, '_')}.json`), JSON.stringify(snap));
}
