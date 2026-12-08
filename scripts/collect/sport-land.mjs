// Sammler, Teil der Phase „sport-termine“ für Länder außerhalb Deutschlands (30.11.2026): Heimspiele der großen Fußballligen aus openfootball
// (CC0, Spielpläne mit Anstoß in Ortszeit) und Spielorte aus Wikidata (CC0, Vereine der Liga mit Heimstadion) → sport.json und Einträge (Merkmal sport).
// Je Liga höchstens alle FOOTBALL.refreshH Stunden, Vereine einmal je Woche; fällt eine Quelle aus, bleibt der letzte Stand. FOOTBALL_URL leer = aus.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import * as C from '../../lib/pulse-core.js';
import * as CX from '../../lib/pulse-context.js';
import { LAND } from '../../lib/pulse-zone.js';
import { DATE_ONLY, FOOTBALL, clubIndex, clubQuery, clubSearchQuery, footballRows, footballSeason, footballVenues, teamTokens } from '../../lib/pulse-sport-land.js';

export async function runLandSport(ctx) {
  const { DATA, UA, log, now } = ctx, sf = path.join(DATA, 'sport.json'), base = process.env.FOOTBALL_URL ?? FOOTBALL.base, wd = process.env.FOOTBALL_WD ?? 'https://query.wikidata.org/sparql';
  const leagues = FOOTBALL.leagues[/** @type {keyof typeof FOOTBALL.leagues} */ (LAND)] || [], clubLeagues = FOOTBALL.clubLeagues[/** @type {keyof typeof FOOTBALL.clubLeagues} */ (LAND)] || [];
  try {
    const prev = existsSync(sf) ? JSON.parse(await readFile(sf, 'utf8')) : null;
    let rows = Array.isArray(prev?.matches) && prev?.source === 'openfootball' ? prev.matches : [];
    let dateOnly = Array.isArray(prev?.ohneZeit) && prev?.source === 'openfootball' ? prev.ohneZeit : []; // Spiele ohne Uhrzeit (8.12.2026): nur Wirkung am Stadion
    const fetched = { ...(prev?.source === 'openfootball' ? prev.fetched || {} : {}) }; let clubs = Array.isArray(prev?.clubs) ? prev.clubs : [], clubsAt = prev?.clubsAt ?? null;
    const get = async (url, accept) => { const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), 30e3); try { const r = await fetch(url, { headers: { 'User-Agent': UA, accept }, signal: ctrl.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); } finally { clearTimeout(tm); } };
    if (base) {
      const season = footballSeason(now);
      for (const lg of leagues) {
        if (fetched[lg]?.at && now - fetched[lg].at < FOOTBALL.refreshH * 3600e3 && fetched[lg].season === season && Array.isArray(prev?.ohneZeit)) continue; // ohne ohneZeit (vor 8.12.) einmal neu
        try { const r = footballRows(await get(`${base}/${season}/${lg}.json`, 'application/json'), lg); rows = [...rows.filter(x => x[1] !== lg), ...r.rows]; dateOnly = [...dateOnly.filter(x => x[1] !== lg), ...r.dateOnly]; fetched[lg] = { at: now, season, n: r.rows.length, noTime: r.noTime }; }
        catch (e) { const miss = /HTTP 404/.test(String(e?.message)); fetched[lg] = { ...(fetched[lg] || {}), at: miss ? now : fetched[lg]?.at, season, failedAt: now, error: miss ? 'noch nicht veröffentlicht' : String(e?.message || e).slice(0, 80) }; if (!miss) log(`Sport ${lg}: ${e?.message || e}`); } // 404: nach refreshH wieder versuchen, ohne Meldung
      }
    }
    if (wd && leagues.length && clubLeagues.length && (!clubsAt || now - clubsAt > FOOTBALL.clubRefreshDays * 86400e3 || !clubs.length)) {
      try { const c = clubIndex(await get(`${wd}?format=json&query=${encodeURIComponent(clubQuery(clubLeagues))}`, 'application/sparql-results+json')); if (c.length) { clubs = c.map(x => ({ ...x, keys: [...x.keys] })); clubsAt = now; } }
      catch (e) { log(`Sport Vereine (Wikidata): ${e?.message || e}`); }
    }
    rows = rows.filter(x => x[2] >= now - CX.SPORT.pastDays * 86400e3 && x[2] <= now + CX.SPORT.keepAheadDays * 86400e3).sort((a, b) => a[2] - b[2] || String(a[0]).localeCompare(String(b[0])));
    const dLo = new Date(now - DATE_ONLY.keepPastDays * 86400e3).toISOString().slice(0, 10), dHi = new Date(now + DATE_ONLY.keepAheadDays * 86400e3).toISOString().slice(0, 10);
    dateOnly = dateOnly.filter(x => x[2] >= dLo && x[2] <= dHi).sort((a, b) => String(a[2]).localeCompare(String(b[2])) || String(a[0]).localeCompare(String(b[0])));
    const agsAt = (lat, lon) => (ctx.index ? C.assignMunicipality(ctx.index, lat, lon)?.ags ?? null : null);
    // Mannschaften ohne Verein in den Ligen: einmal je Woche über die Wikidata-Suche (höchstens 8 je Lauf), Treffer zählen wie Vereine der Liga
    const searched = { ...(prev?.source === 'openfootball' ? prev.searched || {} : {}) };
    const extra = () => Object.entries(searched).filter(([, v]) => v?.qid).map(([team, v]) => ({ qid: v.qid, keys: new Set([teamTokens(team).join(' ')]), toks: [teamTokens(team)], lat: v.lat, lon: v.lon }));
    let fv = footballVenues(rows, [...clubs.map(c => ({ ...c, keys: new Set(c.keys) })), ...extra()], agsAt, LAND);
    if (wd && fv.unknown.length) {
      let n = 0;
      for (const team of fv.unknown) {
        if (searched[team]?.at && now - searched[team].at < FOOTBALL.clubRefreshDays * 86400e3) continue; if (n++ >= 8) break;
        try { const b = (await get(`${wd}?format=json&query=${encodeURIComponent(clubSearchQuery(team))}`, 'application/sparql-results+json'))?.results?.bindings?.[0], m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(b?.coord?.value || '');
          searched[team] = m ? { at: now, qid: String(b.club.value).split('/').pop(), lat: +m[2], lon: +m[1] } : { at: now, qid: null }; }
        catch (e) { log(`Sport Suche ${team}: ${e?.message || e}`); }
      }
      fv = footballVenues(rows, [...clubs.map(c => ({ ...c, keys: new Set(c.keys) })), ...extra()], agsAt, LAND);
    }
    const sp = CX.sportEntries(rows, fv.venues, { now, src: (lg) => `https://github.com/openfootball/football.json (${lg})`, idPrefix: 'openfootball' });
    ctx.sportCurated = CX.checkCurated({ ereignisse: sp.entries }).ok; // ohne Lernphase-Datum: zählt sofort, greift nach den Datenschwellen von selbst
    await writeFile(sf, JSON.stringify({ version: 1, at: now, source: 'openfootball', sourceText: 'openfootball/football.json (gemeinfrei, CC0) und Wikidata (CC0)', license: 'CC0-1.0', leagues,
      window: { beforeMin: CX.SPORT.beforeMin, afterMin: CX.SPORT.afterMin, pastDays: CX.SPORT.pastDays, aheadDays: CX.SPORT.aheadDays }, active: true, fetched, clubsAt, clubs, searched,
      matchFields: ['id', 'liga', 'anstoss_utc_ms', 'heim', 'gast'], matches: rows, ohneZeitFields: ['id', 'liga', 'tag', 'heim', 'gast'], ohneZeit: dateOnly, entries: sp.entries, unknown: fv.unknown, noAgs: fv.noAgs }));
    if (fv.unknown.length || fv.noAgs.length) log(`Sport: ohne Verein ${fv.unknown.join(', ') || '–'} · Stadion außerhalb ${fv.noAgs.join(', ') || '–'}`);
    const noTime = Object.values(fetched).reduce((a, f) => a + (f?.noTime || 0), 0);
    log(`Sport (openfootball): ${rows.length} Spiele mit Anstoßzeit im Fenster${noTime ? ` (${noTime} ohne Uhrzeit, davon ${dateOnly.length} rund um heute nur für die Wirkung am Stadion)` : ''}, ${clubs.length} Vereine mit Stadion, ${sp.entries.length} Heimspiele als Veranstaltung`);
  } catch (e) { log(`Sport: ${e.message}`); }
}
