// Sammler, Teil der Phase „alarme“ (7.12.2026): Wochenbericht am Montag ab 6 Uhr Ortszeit (lib/pulse-weekly.js) → auflagen/wochenbericht.json
// (alle Gemeinden mit Feed und mindestens WEEKLY.minTrips Fahrten) und per ntfy an dieselben Gemeinden wie das Tagesbriefing (BRIEFING_AGS).
// Einmal je Woche: der Schlüssel der Berichtswoche steht in der Datei; fällt der Montag aus, kommt der Bericht am Dienstag.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as W from '../../lib/pulse-weekly.js';
import * as CX from '../../lib/pulse-context.js';
import * as EP from '../../lib/pulse-event-places.js';
import { dayOf, hourOf } from '../../lib/pulse-track.js';
import { ZONE } from '../../lib/pulse-zone.js';
import * as AL from '../../lib/pulse-alarme.js';

const rd = async (/** @type {string} */ f) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : null);

/**
 * @param {{ DATA: string, now: number, log: (s: string) => void }} ctx
 * @param {{ agsList: string[], name: (ags: string) => string, items: any[], topic?: string|null, pushTo?: string[], base: string, dataBase?: string, since?: number }} o
 */
export async function weeklyReport(ctx, { agsList, name, items, topic = null, pushTo = [], base, dataBase = '', since = 0 }) {
  const { DATA, now, log } = ctx, file = path.join(DATA, 'auflagen', 'wochenbericht.json');
  try {
    const prev = await rd(file).catch(() => null), week = W.weeklyDue(prev?.woche?.key ?? null, dayOf(now), hourOf(now));
    // Verlauf und Feed (8.12.2026): fehlt der Verlauf, einmal sofort nachtragen (ohne neuen Bericht und ohne Push)
    if (!week) { if (prev && (!prev.verlauf || !prev.verlaufArt || !prev.verlaufOp || !prev.archivOp)) await historyAndFeeds(ctx, prev, { name, base, dataBase, since, file }); return; }
    const [sum, sp, vd, cu, zt] = await Promise.all(['events/daily-summary.json', 'sport.json', 'veranstaltungen.json', 'ereignisse.json', 'auflagen/veranstaltungsziele.json'].map(f => rd(path.join(DATA, f)).catch(() => null)));
    if (!sum) { log('Wochenbericht: events/daily-summary.json fehlt'); return; }
    // Alarme der Woche je Gemeinde und Art (Bündel zählen bei ihren Gemeinden nicht doppelt: nur Einträge mit Gemeinde-Kennziffer; Nachträge follow nicht)
    const t0 = Date.parse(`${week.von}T00:00:00Z`) - 14 * 3600e3, t1 = Date.parse(`${week.bis}T23:59:59Z`) + 14 * 3600e3, al = /** @type {Record<string, Record<string, number>>} */ ({});
    for (const x of items || []) { if (x.follow || !(x.at >= t0 && x.at <= t1) || !/^\d{8}$/.test(x.ags || '') || dayOf(x.at) < week.von || dayOf(x.at) > week.bis) continue; const a = (al[x.ags] ??= {}); a[x.kind] = (a[x.kind] || 0) + 1; }
    // was diese Woche ansteht (ab jetzt 7 Tage), mit Ort und gemessener Wirkung am Ort
    let allEv = /** @type {any[]} */ ([]), evs = /** @type {any[]} */ ([]);
    try { allEv = CX.eventList({ sport: sp, venues: vd, curated: cu?.ereignisse || [], now, pastDays: 0, aheadDays: 7 }).filter(e => (e.endMs ?? 0) >= now); evs = EP.placeEvents(allEv, { sport: sp, venues: vd }); } catch { /* ohne Termine */ }
    const tag = (/** @type {any} */ e) => new Intl.DateTimeFormat('de-DE', { weekday: 'short', ...(e.noTime ? {} : { hour: '2-digit', minute: '2-digit' }), timeZone: ZONE }).format(e.beginn);
    // Zuverlässigkeit der Feeds (10.12.2026): Jahresbuch der Woche (beide Jahre beim Jahreswechsel), zuletzt bekannte Gemeinden je Quelle (coverage.json)
    const years = [...new Set([week.von.slice(0, 4), week.bis.slice(0, 4)])], ledgers = await Promise.all(years.map(y => rd(path.join(DATA, 'auflagen', `verfuegbarkeit-${y}.json`)).catch(() => null)));
    const [cov, lat] = await Promise.all(['coverage.json', 'latest.json'].map(f => rd(path.join(DATA, f)).catch(() => null)));
    const srcOps = /** @type {Record<string, string>} */ ({}); for (const r of lat?.sources || []) if (!r.candidate && !['duplicate', 'retired'].includes(r.status) && r.operator) srcOps[r.id] = r.operator;
    const eff = vd?.wirkung?.orte || {}, out = /** @type {Record<string, any>} */ ({});
    for (const ags of agsList) {
      const fig = W.weekFigures(sum, ags, week); if (!(fig.trips >= W.WEEKLY.minTrips)) continue;
      const said = new Set(); // gemessene Wirkung je Ort nur beim ersten Termin dort
      const mine = evs.filter(e => e.ags.includes(ags)).sort((a, b) => (b.cap || 0) - (a.cap || 0) || a.beginn - b.beginn).slice(0, W.WEEKLY.maxEvents).map(e => ({ titel: String(e.titel).replace(/ \([^)]*Anstoß[^)]*\)$/, ''), ort: e.place, cap: e.cap, tag: tag(e), ms: e.beginn, noTime: !!e.noTime, wirkung: eff[e.key] && !said.has(e.key) && said.add(e.key) ? EP.effectText(eff[e.key][1], (n) => new Intl.NumberFormat('de-DE').format(n)) : null }));
      const feeds = W.feedReliability({ ledgers, srcAgs: cov?.sourceAgs || null, ops: srcOps, ags, week });
      const pt = W.ptWeek(await rd(path.join(DATA, 'oepnv', `${ags}.json`)).catch(() => null), week, dayOf(now)); // ÖPNV der Woche (12.12.2026, N-4)
      const wb = W.wbWeek(await rd(path.join(DATA, 'ops-input', 'wettbewerb', `${ags}.json`)).catch(() => null)); // Wettbewerb je Zelle (12.12.2026, N-6)
      const wIn = { name: name(ags), week, fig, alarms: al[ags] || {}, events: mine, nextCount: allEv.filter(e => e.ags.includes(ags)).length, targets: EP.targetSummary(zt?.items, ags, week.von, week.bis), feeds, overhang: EP.overhangSummary(zt?.items, ags, week.von, week.bis), weak: W.weakFeeds(W.feedHistory(prev?.verlaufFeeds?.[ags], week, feeds)) , pt, wb };
      // Runde AJ: englisch dazu (titleEn, textEn) für die Oberfläche; Feed und Push bleiben deutsch
      const b = W.weeklyText(wIn), bEn = b && W.weeklyText(wIn, 'en');
      if (b) out[ags] = { ...b, ...(bEn ? { titleEn: bEn.title, textEn: bEn.text } : {}), feeds, fahrten: fig.trips, vorwoche: fig.prevTrips, tage: fig.days, tageVorwoche: fig.prevDays, jeFahrzeug: fig.perVeh == null ? null : +fig.perVeh.toFixed(2), anbieter: fig.ops.slice(0, 6), alarme: al[ags] || {}, oepnv: pt ? { n: pt.n, punkt: Math.round(pt.punkt * 1e4) / 1e4, ausfall: Math.round(pt.ausfall * 1e4) / 1e4, rt: pt.rt == null ? null : Math.round(pt.rt * 1000) / 1000 } : null };
    }
    const doc = { version: 1, at: now, woche: { key: week.key, kw: week.kw, von: week.von, bis: week.bis }, hinweis: 'Wochenbericht je Gemeinde (lib/pulse-weekly.js): Fahrten aus events/daily-summary.json, Alarme aus auflagen/alarme.json, Termine aus veranstaltungen.json/sport.json/ereignisse.json; verlauf je Gemeinde [Woche, KW, Montag, Fahrten, je Fahrzeug und Tag], verlaufArt dasselbe je Fahrzeugart, verlaufOp je Anbieter; archiv = letzte Berichte für feeds/<AGS>-woche.xml; gemeinden[AGS].titleEn/textEn = derselbe Bericht englisch für die Oberfläche (Feed deutsch)', gemeinden: out, verlauf: prev?.verlauf || {}, verlaufArt: prev?.verlaufArt || {}, verlaufOp: prev?.verlaufOp || {}, archiv: prev?.archiv || {}, archivOp: prev?.archivOp || {}, verlaufFeeds: prev?.verlaufFeeds || {} };
    await historyAndFeeds(ctx, doc, { name, base, dataBase, since, file, sum });
    log(`Wochenbericht KW ${week.kw}: ${Object.keys(out).length} Gemeinden`);
    if (topic) for (const ags of pushTo) { const b = out[ags]; if (b) await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, { method: 'POST', body: b.text, headers: { Title: b.title, Tags: 'calendar', Priority: '2', Click: `${base}?scope=${ags}#stadt` }, signal: AbortSignal.timeout(8000) }).catch(() => {}); }
  } catch (e) { log(`Wochenbericht: ${/** @type {any} */ (e)?.message || e}`); }
}

/**
 * Verlauf je Gemeinde (WEEKLY.keepWeeks Wochen aus events/daily-summary.json, mit dem bisherigen zusammengeführt), Archiv der letzten
 * WEEKLY.feedItems Berichte und Atom-Feed feeds/<AGS>-woche.xml; schreibt die Datei.
 * @param {{ DATA: string, now: number, log: (s: string) => void }} ctx @param {any} doc @param {{ name: (a: string) => string, base: string, dataBase: string, since: number, file: string, sum?: any }} o
 */
async function historyAndFeeds(ctx, doc, { name, base, dataBase, since, file, sum = null }) {
  const { DATA, log } = ctx;
  sum ??= await rd(path.join(DATA, 'events', 'daily-summary.json')).catch(() => null); if (!sum) return;
  const idx = W.groupsByAgs(sum), verlauf = { ...(doc.verlauf || {}) }, verlaufArt = { ...(doc.verlaufArt || {}) }, verlaufOp = { ...(doc.verlaufOp || {}) }, archiv = { ...(doc.archiv || {}) }, archivOp = /** @type {Record<string, Record<string, any[]>>} */ ({ ...(doc.archivOp || {}) }), verlaufPt = /** @type {Record<string, any[][]>} */ ({ ...(doc.verlaufPt || {}) }), verlaufFeeds = { ...(doc.verlaufFeeds || {}) };
  for (const [ags, b] of Object.entries(doc.gemeinden || {})) {
    verlauf[ags] = W.weekHistory(sum, ags, verlauf[ags] || [], idx);
    // je Fahrzeugart (8.12.2026): Städtevergleich nach Art, E-Scooter und Stationsräder nicht gemischt
    const va = { ...(verlaufArt[ags] || {}) }; for (const ty of W.typesOf(idx, ags)) { const h = W.weekHistory(sum, ags, va[ty] || [], idx, ty); if (h.length) va[ty] = h; } verlaufArt[ags] = va;
    const vo = { ...(verlaufOp[ags] || {}) }; for (const op of W.opsOf(idx, ags)) { const h = W.weekHistory(sum, ags, vo[op] || [], idx, null, op); if (h.length) vo[op] = h; } verlaufOp[ags] = vo; // je Anbieter (8.12.2026)
    const it = { id: `woche:${ags}:${doc.woche.key}`, at: doc.at, ags, kind: 'woche', op: null, level: 'info', title: b.title, text: b.text };
    archiv[ags] = [it, ...(archiv[ags] || []).filter((/** @type {any} */ x) => x.id !== it.id)].slice(0, W.WEEKLY.feedItems);
    // je Anbieter (9.12.2026): Wochen-Eintrag für dessen Feed (feeds/<AGS>-op-<Anbieter>.xml, Phase alarme liest archivOp)
    const ao = { ...(archivOp[ags] || {}) }; for (const x of W.opWeekItems({ ags, name: name(ags), week: doc.woche, b, at: doc.at })) ao[/** @type {string} */ (x.op)] = [x, ...(ao[/** @type {string} */ (x.op)] || []).filter((/** @type {any} */ y) => y.id !== x.id)].slice(0, W.WEEKLY.feedItems);
    archivOp[ags] = ao;
    if (b.feeds?.length) verlaufFeeds[ags] = W.feedHistory(verlaufFeeds[ags], doc.woche, b.feeds); // Ausfall-Trend (11.12.2026)
    if (b.oepnv) verlaufPt[ags] = W.ptHistory(verlaufPt[ags], doc.woche, b.oepnv); // ÖPNV-Städtevergleich (12.12.2026, P-4)
  }
  doc.verlauf = verlauf; doc.verlaufArt = verlaufArt; doc.verlaufOp = verlaufOp; doc.archiv = archiv; doc.archivOp = archivOp; doc.verlaufFeeds = verlaufFeeds; doc.verlaufPt = verlaufPt;
  await writeFile(file, JSON.stringify(doc));
  await mkdir(path.join(DATA, 'feeds'), { recursive: true });
  for (const [ags, list] of Object.entries(archiv)) await writeFile(path.join(DATA, 'feeds', `${ags}-woche.xml`), AL.atomFeed({ ags, name: name(ags), kind: 'woche', items: list, base, dataBase, since: since || doc.at }));
  log(`Wochenbericht: Verlauf und Feed für ${Object.keys(archiv).length} Gemeinden`);
}

/**
 * Wochenberichte der Länder als eine Push-Nachricht (8.12.2026, Phase welt): einmal je Woche, wenn die meisten Länder ihren Bericht haben
 * (W.landsWeekly); gemerkt in welt/wochenpush.json. NTFY_TOPIC wie die Alarme; ohne Thema nur die Datei (für die Ansicht und Tests).
 * @param {{ DATA: string, log: (s: string) => void }} ctx @param {string[]} lands
 */
export async function landsWeekPush(ctx, lands) {
  const { DATA, log } = ctx, f = path.join(DATA, 'welt', 'wochenpush.json');
  try {
    const docs = /** @type {Array<[string, any]>} */ ([]);
    for (const cc of lands) { const d = await rd(path.join(DATA, 'laender', cc, 'auflagen', 'wochenbericht.json')).catch(() => null); if (d) docs.push([cc, d]); }
    const msg = W.landsWeekly(docs), prev = await rd(f).catch(() => null); if (!msg || prev?.key === msg.key) return null;
    const topic = process.env.NTFY_TOPIC; let pushed = false;
    if (topic) { const latin1 = (/** @type {string} */ t) => String(t).replace(/[–—]/g, '-').replace(/[„“”]/g, '"').replace(/[‚‘’]/g, "'").replace(/[^\x20-\xff]/g, '');
      try { const r = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, { method: 'POST', body: msg.text, headers: { Title: latin1(msg.title), Tags: 'woche', Priority: '2', Click: 'https://fcou1005.github.io/mobility-pulse/#laender' }, signal: AbortSignal.timeout(10000) }); pushed = r.ok; } catch { pushed = false; } }
    await writeFile(f, JSON.stringify({ ...msg, at: Date.now(), pushed }));
    log(`Wochenberichte der Länder: ${msg.title}${pushed ? ' (Push)' : ''}`); return msg;
  } catch (e) { log(`Wochenberichte der Länder: ${/** @type {any} */ (e)?.message || e}`); return null; }
}
