// Sammler, Phase „alarme“ (S5.2, F3): Ereignisse je Gemeinde aus dem Vergleich mit dem vorigen Lauf (lib/pulse-alarme.js) → auflagen/alarme.json
// und Atom-Feeds feeds/<AGS>.xml (alle Themen), feeds/<AGS>-<Thema>.xml und feeds/<AGS>-op-<Anbieter>.xml (9.12.2026). Feeds werden nur neu geschrieben, wenn sich ihr Inhalt ändert.
// Optional Push über ntfy (NTFY_TOPIC, z. B. aus einer Repository-Variable im Workflow): höchstens 20 neue Alarme je Lauf.
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as AL from '../../lib/pulse-alarme.js';
import * as BR from '../../lib/pulse-briefing.js';
import * as EP from '../../lib/pulse-event-places.js';
import { weeklyReport } from './wochenbericht.mjs';
import { feedTrendAlarms } from '../../lib/pulse-weekly.js';
import { fpwAlarms } from '../../lib/pulse-oepnv-fpw.js';
import { upcomingSupply, recordTargets } from './event-supply.mjs';
import { licenceRun } from './lizenz-waechter.mjs';
import { alarmItems as angebotItems } from '../../lib/pulse-angebot.js';
// HTTP-Kopfzeilen nur Latin-1: „–“ in Titeln (Heim – Gast) ließ fetch scheitern, der Push fiel still aus (8.12.2026)
const latin1 = (/** @type {string} */ t) => String(t).replace(/[–—]/g, '-').replace(/[„“”]/g, '"').replace(/[‚‘’]/g, "'").replace(/[^\x20-\xff]/g, '');
import * as CX from '../../lib/pulse-context.js';
import { dayOf, hourOf } from '../../lib/pulse-track.js';
import * as SV from '../../lib/pulse-schema.js';
import { LAND, ZONE } from '../../lib/pulse-zone.js';

const BASE = 'https://fcou1005.github.io/mobility-pulse/', DATA_BASE = 'https://raw.githubusercontent.com/fcou1005/mobility-pulse/data/';
const FEED_DROP_MAX = 600;
const ENERGIE_LAGE = 'https://raw.githubusercontent.com/fcou1005/mobility-pulse/energie-de/laden/lage.json';

/** Störungsliste der Ladestationen (höchstens 3 Stunden alt): aus dem Branch des Energie-Sammlers, sonst aus dem eigenen Datenstand; null = nichts Aktuelles.
 * ENERGIE_URL='' oder gesetztes LADEN_URL (Tests): kein Abruf. */
async function ladenFaults(/** @type {string} */ DATA, /** @type {number} */ now, /** @type {string} */ UA) {
  if (LAND !== 'DE') return null;
  const url = process.env.ENERGIE_URL ?? (process.env.LADEN_URL == null ? ENERGIE_LAGE : ''), ok = (/** @type {any} */ L) => !!L && now - (+L.at || 0) < 3 * 3600e3;
  let L = null; if (url) try { const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) }); if (r.ok) L = await r.json(); } catch { L = null; }
  // ohne Abruf (Tests) aus dem eigenen Datenstand; der Ersatzstand im Branch data hat einen eigenen Üblich-Wert und würde Störungen doppelt melden
  if (!url) try { L = JSON.parse(await readFile(path.join(DATA, 'laden', 'lage.json'), 'utf8')); } catch { L = null; }
  return ok(L) ? L.stoer ?? null : null;
}

export async function run(ctx) {
  const { DATA, latest, log, now } = ctx;
  try {
    const rd = async (f) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : null);
    const logFile = path.join(DATA, 'auflagen', 'alarme.json');
    const prev = await rd(logFile).catch(() => null);
    const pricing = await rd(path.join(DATA, 'pricing.json')).catch(() => null);
    const munis = latest?.municipalities || {};
    const laden = await ladenFaults(DATA, now, ctx.UA);
    const name = (ags) => munis[ags]?.name || laden?.find((/** @type {any} */ x) => x.ags === ags)?.name || ags;
    // Nachfrage gegen Plan (lib/pulse-alarme.js DEMAND): nur mit aktiver Prognose der Mikromobilität
    const fcL = await rd(path.join(DATA, 'forecast', 'latest.json')).catch(() => null), fcS = fcL?.status === 'active' ? await rd(path.join(DATA, 'forecast', 'series.json')).catch(() => null) : null;
    // Veranstaltungen in den nächsten 2,5 h mit gemessener Wirkung: Bedarf gegen Fahrzeuge ≤ 500 m (8.12.2026, event-supply.mjs; auch für die Disposition)
    ctx.eventSupply = await upcomingSupply(ctx);
    // Einmalig (bis 15.12.2026): die Einträge „ÖPNV eingeschränkt“ des ersten Laufs verglichen über den Fahrplanwechsel am 13.12. hinweg (104 Städte „heute weniger“)
    // – aus Protokoll und Feeds nehmen und mit dem behobenen Vergleich neu bewerten (gemeldete Tage vergessen)
    const einFix = !!prev && !prev.einFix && now < Date.parse('2026-12-15T00:00:00Z'); if (einFix && prev.state) delete prev.state.ein;
    const cur = AL.snapshot({ latest, caps: ctx.caps || null, pricing, pt: ctx.ptNow || null, dem: fcS ? AL.demandNow(fcS, hourOf(now)) : null, gaps: fcL?.dataGaps || null, today: dayOf(now), hour: hourOf(now), events: ctx.eventSupply, laden, storm: ctx.storm || null, ein: ctx.einNext || null });
    const fresh0 = AL.detect(prev?.state || null, cur, { now, muniName: name });
    // Ziele festhalten (mit Alarm-Kennung), Ergebnisse gemeldeter Termine als Nachtrag (8.12.2026, follow: nicht als Alarm gezählt, Push leise)
    const results = await recordTargets(ctx, ctx.eventSupply, { alarmed: new Set(fresh0.filter(x => x.kind === 'event' && x.ref).map(x => /** @type {string} */ (x.ref))) });
    // Ausfall-Trend (11.12.2026): Anbieter zwei Wochen in Folge unter 95 % laut Wochenbericht, einmal je Woche
    const trend = feedTrendAlarms(await rd(path.join(DATA, 'auflagen', 'wochenbericht.json')).catch(() => null), { now, seen: new Set((prev?.items || []).map((/** @type {any} */ x) => x.id)), name });
    // Fahrplanwechsel (12.12.2026, P-1): je Gemeinde einmal, vom Tag davor bis 3 Tage danach
    const veh = /** @type {Record<string, number>} */ ({}); for (const [k, g] of Object.entries(latest?.groups || {})) { const a = k.split('|')[0]; veh[a] = (veh[a] || 0) + (g.available ?? g.total ?? 0); }
    // Einmalig bis 16.12.2026: die Einträge des ersten Laufs (Linien je Verkehrsart getrennt: „Entfallen: M17, M17“, RE1 entfallen und häufiger) neu
    // aus dem Vergleich je Linienname schreiben, ohne erneuten Push
    const fpwFix = !!prev && !prev.fpwFix && now < Date.parse('2026-12-16T00:00:00Z');
    const fpw = fpwAlarms(ctx.fpwAll || null, { now, today: dayOf(now), seen: new Set((prev?.items || []).filter((/** @type {any} */ x) => !(fpwFix && x.kind === 'fahrplan')).map((/** @type {any} */ x) => x.id)), name, veh });
    // Lizenz-Wächter (12.12.2026, T-1): geänderte Lizenzangaben, stabil über 3 Läufe
    const lz = await licenceRun(ctx, { name }).catch((e) => { log(`Lizenz-Wächter: ${e.message}`); return { items: [], pushes: [] }; });
    // Anbieter neu, abgezogen, wieder da (1.01.2027, Phase angebot)
    const ang = angebotItems(ctx.angebot || [], now);
    const fresh = [...fresh0, ...(results || []), ...trend, ...fpw, ...lz.items, ...ang];
    AL.carryPriceSeen(prev?.state || null, cur, now);
    const doc = SV.withSchema('auflagen', AL.updateLog(prev, fresh, { now, state: cur }));
    if (einFix) { const n0 = doc.items.length; doc.items = doc.items.filter((/** @type {any} */ x) => !(x.kind === 'einschr' && x.at < now)); log(`Alarme: ${n0 - doc.items.length} Einträge „ÖPNV eingeschränkt“ des ersten Laufs entfernt, neu bewertet`); }
    doc.einFix = !!(prev?.einFix || einFix);
    if (fpwFix) { const n0 = doc.items.length; doc.items = doc.items.filter((/** @type {any} */ x) => !(x.kind === 'fahrplan' && x.at < now)); log(`Alarme: ${n0 - doc.items.length} Einträge „Fahrplanwechsel“ des ersten Laufs ersetzt`); }
    doc.fpwFix = !!(prev?.fpwFix || fpwFix);
    // Einmalig bis 15.12.2026: die Fehlalarme „liefert kaum Fahrzeuge“ vom 8.12. vor 10 Uhr (fehlende Gruppen ohne Fahrt im Tagesstand, behoben mit
    // dataGaps present) aus Protokoll und Feeds nehmen – sonst zählt sie der Wochenbericht KW 50 als Alarme. Echte Lücken desselben Tags bleiben.
    if (now < Date.parse('2026-12-15T00:00:00Z')) { const real = new Set((fcL?.dataGaps || []).filter(g => g.day === '2026-12-08').map(g => `${g.scope}|${g.op}`)), a0 = Date.parse('2026-12-07T23:00:00Z'), a1 = Date.parse('2026-12-08T09:00:00Z'), n0 = doc.items.length;
      doc.items = doc.items.filter(x => !(x.kind === 'gap' && x.at >= a0 && x.at < a1 && !real.has(`${x.ags}|${x.op}`))); if (doc.items.length < n0) log(`Alarme: ${n0 - doc.items.length} Fehlalarme „liefert kaum Fahrzeuge“ vom 8.12. entfernt`); }
    await mkdir(path.join(DATA, 'auflagen'), { recursive: true });
    await writeFile(logFile, JSON.stringify(doc));
    const freshB = AL.bundleItems(fresh, name); // Sammelmeldungen je Anbieter (Push, Protokoll)
    if (fresh.length) log(`Alarme: ${fresh.length} neu (${AL.KINDS.map(k => [k, fresh.filter(x => x.kind === k).length]).filter(x => x[1]).map(([k, n]) => `${AL.KIND_DE[k]} ${n}`).join(', ')})${freshB.length < fresh.length ? `, zusammengefasst ${freshB.length}: ${freshB.filter(x => x.ags === 'DE').map(x => x.title).join(' · ')}` : ''}`);
    // Feeds je Gemeinde mit mindestens einer Quelle; „since“ = erster Lauf mit Feeds (fester Wert, damit leere Feeds stabil bleiben)
    await mkdir(path.join(DATA, 'feeds'), { recursive: true });
    const since = prev?.feedsSince || now; doc.feedsSince = since; await writeFile(logFile, JSON.stringify(doc));
    // Feeds für Gemeinden mit mindestens 20 Fahrzeugen, amtlicher Obergrenze oder einem Alarm im Protokoll (sonst > 7.000 Dateien für Kleinstorte)
    const fleet = {}; for (const [k, g] of Object.entries(latest?.groups || {})) { const a = k.split('|')[0]; fleet[a] = (fleet[a] || 0) + (g.total || 0); }
    const capped = new Set((ctx.caps || []).map(c => c.ags)), alarmed = new Set(doc.items.map(x => x.ags));
    const minFeed = +process.env.FEED_MIN_FLEET || 20; // Länder-Datenstände: 50
    const agsList = Object.keys(munis).filter(a => /^\d{8}$/.test(a) && ((fleet[a] || 0) >= minFeed || capped.has(a) || alarmed.has(a))).sort();
    let written = 0;
    for (const ags of agsList) for (const kind of [null, ...AL.FEED_KINDS]) {
      const f = path.join(DATA, 'feeds', `${ags}${kind ? `-${kind}` : ''}.xml`);
      const xml = AL.atomFeed({ ags, name: name(ags), kind, items: doc.items, base: BASE, dataBase: DATA_BASE, since });
      if (existsSync(f) && (await readFile(f, 'utf8')) === xml) continue;
      await writeFile(f, xml); written++;
    }
    // Feeds je Anbieter (9.12.2026): feeds/<AGS>-op-<slug>.xml für Anbieter mit mindestens minFeed Fahrzeugen in der Gemeinde oder einem Alarm im Protokoll
    // (sonst fehlte der Feed gerade bei „Quelle aus“ und Stationsanbietern ohne Fahrzeugliste: 144 von 273 Anbietern mit Alarm) – nur Alarme, die ihn betreffen
    const opsOf = /** @type {Record<string, Record<string, number>>} */ ({}); for (const [k, g] of Object.entries(latest?.groups || {})) { const [a, op] = k.split('|'); if (op) ((opsOf[a] ??= {})[op] = (opsOf[a][op] || 0) + (g.total || 0)); }
    for (const x of doc.items) for (const op of [x.op, ...(x.ops || [])]) if (op && x.ags) { const o = (opsOf[x.ags] ??= {}); o[op] = Math.max(o[op] || 0, minFeed - 0.5); } // mit Alarm: zählt, hinter den Flotten
    const opFeeds = /** @type {Record<string, string[][]>} */ ({}), weekOp = (await rd(path.join(DATA, 'auflagen', 'wochenbericht.json')).catch(() => null))?.archivOp || {}; // Wochen-Einträge je Anbieter (9.12.2026)
    for (const ags of agsList) for (const [op, n] of Object.entries(opsOf[ags] || {}).sort((a, b) => b[1] - a[1])) {
      if (n < minFeed - 0.5 || opFeeds[ags]?.some(r => r[1] === AL.opSlug(op))) continue; (opFeeds[ags] ??= []).push([op, AL.opSlug(op)]);
      const f = path.join(DATA, 'feeds', `${ags}-op-${AL.opSlug(op)}.xml`), xml = AL.atomFeed({ ags, name: name(ags), op, items: [...doc.items, ...(weekOp[ags]?.[op] || [])].sort((a, b) => b.at - a.at), base: BASE, dataBase: DATA_BASE, since });
      if (existsSync(f) && (await readFile(f, 'utf8')) === xml) continue;
      await writeFile(f, xml); written++;
    }
    await writeFile(path.join(DATA, 'feeds', 'index.json'), JSON.stringify({ at: since, kinds: AL.FEED_KINDS, municipalities: agsList, operators: opFeeds }));
    // Feeds von Gemeinden, die nicht mehr dazugehören, entfernen – höchstens 600 je Lauf: der Datenstand-Schutz (scripts/data-guard.mjs)
    // bricht ab, wenn ein Lauf weniger als 90 % der bisherigen Dateien hat (rund 13.600 Dateien → Abbau über mehrere Läufe)
    const keep = new Set(agsList), drop = (await readdir(path.join(DATA, 'feeds'))).filter(f => { const m = /^(\d{8})(?:-[a-z0-9-]+)?\.xml$/.exec(f); return m && (!keep.has(m[1]) || (f.startsWith(`${m[1]}-op-`) && !opFeeds[m[1]]?.some(r => f === `${m[1]}-op-${r[1]}.xml`))); }).sort(); // dazu Feeds von Anbietern, die weg sind
    for (const f of drop.slice(0, FEED_DROP_MAX)) await rm(path.join(DATA, 'feeds', f));
    if (drop.length) log(`Feeds: ${Math.min(drop.length, FEED_DROP_MAX)} Dateien kleiner Gemeinden entfernt${drop.length > FEED_DROP_MAX ? `, ${drop.length - FEED_DROP_MAX} folgen in den nächsten Läufen` : ''}`);
    if (written) log(`Feeds: ${written} geschrieben (${agsList.length} Gemeinden × ${AL.FEED_KINDS.length + 1})`);
    // F32: Tagesbriefing einmal je Ortstag ab 6 Uhr (Feed feeds/<AGS>-briefing.xml; ntfy nur für BRIEFING_AGS, Vorgabe Stuttgart)
    const topic = process.env.NTFY_TOPIC, bDay = dayOf(now);
    doc.briefings = prev?.briefings || {}; doc.briefingDay = prev?.briefingDay || null;
    if (BR.briefingDue(doc.briefingDay, bDay, hourOf(now))) {
      const fc = await rd(path.join(DATA, 'forecast', 'latest.json')).catch(() => null), yday = dayOf(now - 86400e3);
      const [sp, vd, cu, zt] = await Promise.all(['sport.json', 'veranstaltungen.json', 'ereignisse.json', 'auflagen/veranstaltungsziele.json'].map(f => rd(path.join(DATA, f)).catch(() => null)));
      let evs = []; try { evs = CX.eventList({ sport: sp, venues: vd, curated: cu?.ereignisse || [], now, pastDays: 0, aheadDays: 1 }).filter((/** @type {any} */ e) => dayOf(e.beginn) === bDay); } catch { evs = []; }
      const hhmm = (/** @type {number} */ ms) => new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit', timeZone: ZONE }).format(ms);
      const out = {};
      for (const ags of agsList) {
        const [pt, ak] = await Promise.all([rd(path.join(DATA, 'oepnv', `${ags}.json`)).catch(() => null), rd(path.join(DATA, 'akku', `${ags}.json`)).catch(() => null)]);
        const cap = (ctx.caps || []).find(c => c.ags === ags), ev = evs.filter((/** @type {any} */ e) => (e.ags || []).includes(ags)).sort((a, b) => (b.cap || 0) - (a.cap || 0)).map((/** @type {any} */ e) => ({ titel: e.titel, ort: e.ort, cap: e.cap, zeit: e.noTime ? null : hhmm(e.beginn) }));
        const parts = { name: name(ags), day: bDay, fc: BR.dayForecast(fc, ags, bDay), akku: ak?.totals || null, pt: BR.ptBrief(pt, yday), events: ev, cap: cap ? { total: cap.total, limit: cap.limit } : null,
          review: (zt?.items || []).filter((/** @type {any} */ z) => z.ags === ags && z.day === yday && z.measured && z.need > 0).sort((a, b) => b.need - a.need).map((/** @type {any} */ z) => ({ place: z.place, v: EP.targetVerdict(z), extra: z.measured.extra, need: z.need })) };
        const b = BR.briefingText(parts), en = b && BR.briefingText(parts, 'en'); // Runde AJ: textEn für die englische Oberfläche (Feed und Push deutsch)
        if (b) out[ags] = { id: `briefing:${ags}:${bDay}`, at: now, ags, kind: 'briefing', op: null, level: 'info', ...b, ...(en ? { textEn: en.text } : {}) };
      }
      doc.briefings = out; doc.briefingDay = bDay; await writeFile(logFile, JSON.stringify(doc));
      for (const [ags, b] of Object.entries(out)) await writeFile(path.join(DATA, 'feeds', `${ags}-briefing.xml`), AL.atomFeed({ ags, name: name(ags), kind: 'briefing', items: [b], base: BASE, dataBase: DATA_BASE, since }));
      log(`Tagesbriefing: ${Object.keys(out).length} Gemeinden`);
      const pushTo = (process.env.BRIEFING_AGS || BR.BRIEFING.pushDefault.join(',')).split(',').map(x => x.trim()).filter(Boolean);
      if (topic) for (const ags of pushTo) { const b = out[ags]; if (b) await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, { method: 'POST', body: b.text, headers: { Title: latin1(b.title), Tags: 'briefing', Priority: '2', Click: `${BASE}?scope=${ags}#stadt` }, signal: AbortSignal.timeout(8000) }).catch(() => null); }
    } else await writeFile(logFile, JSON.stringify(doc));
    // Wochenbericht am Montag (7.12.2026, scripts/collect/wochenbericht.mjs): gleiche Push-Gemeinden wie das Briefing
    await weeklyReport(ctx, { agsList, name, items: doc.items || [], topic, pushTo: (process.env.BRIEFING_AGS || BR.BRIEFING.pushDefault.join(',')).split(',').map(x => x.trim()).filter(Boolean), base: BASE, dataBase: DATA_BASE, since });
    // Push über ntfy (frei, ohne Konto): nur wenn ein Thema gesetzt ist
    // Fahrplanwechsel (P-1): Push nur für die Briefing-Gemeinden, sonst stünden je Lauf bis zu 20 Städte im Handy; beim einmaligen Ersatz gar nicht
    const pushFpw = fpwFix ? [] : (process.env.BRIEFING_AGS || BR.BRIEFING.pushDefault.join(',')).split(',').map(x => x.trim());
    // Lizenz (T-1): eine Nachricht je Anbieter und Wechsel statt je Gemeinde
    // W-1: ab AL.PUSH.minKind Einträgen einer Art im Lauf eine Sammelnachricht (Unwetter in 37 Gemeinden = eine Push-Nachricht statt 20)
    const pushB = [...AL.pushBundle(freshB.filter((/** @type {any} */ x) => x.kind !== 'lizenz' && (x.kind !== 'fahrplan' || pushFpw.includes(x.ags))), name, now), ...lz.pushes.slice(0, 5)];
    if (pushB.some((/** @type {any} */ x) => x.bundled)) log(`Push: ${pushB.length} Nachrichten, gebündelt ${pushB.filter((/** @type {any} */ x) => x.bundled).map((/** @type {any} */ x) => `${AL.KIND_DE[/** @type {keyof typeof AL.KIND_DE} */ (x.kind)] || x.kind} ${x.bundled}`).join(', ')}`);
    if (topic && pushB.length) for (const x of pushB.slice(0, 20)) {
      await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, { method: 'POST', body: x.text, headers: { Title: latin1(x.title), Tags: x.kind, Priority: x.level === 'bad' ? '4' : x.follow ? '2' : '3', Click: x.ags === 'DE' ? (x.kind === 'source' || x.kind === 'gap' ? `${BASE}#sources` : BASE) : `${BASE}?scope=${x.ags}#stadt` }, signal: AbortSignal.timeout(8000) }).catch(e => log(`ntfy: ${e.message}`));
    }
  } catch (e) { log(`Alarme: ${e.message}`); }
}
