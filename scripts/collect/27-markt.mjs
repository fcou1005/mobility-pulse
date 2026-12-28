// Sammler, Phase „markt“ (Sprint 7): Deutschland-Index (S7.1), Ereignis- und Preis-Wirkung (S7.2/S7.3), Expansions-Scout (S7.4),
// offene Daten-Pakete und Grafik der Woche (S7.5). Läuft nach „alarme“ und vor „datenvertraege“ (Reihenfolge in scripts/collect.mjs).
//  - index/<JJJJ-MM>.json, index/<JJJJ-MM>-<Art>.svg, offen/<JJJJ-MM>/: einmal, im ersten Lauf nach Monatsende (Vormonat aus archive/)
//  - index/laufend.json: laufender Monat (vorläufig), nur bei geänderten Zahlen neu
//  - grafik/<JJJJ>-W<KW>.svg: einmal je abgeschlossener Kalenderwoche, sobald mindestens 5 volle Tage im Archiv stehen
//  - markt/wirkung.json: je Lauf (Ereignisse aus forecast/series.json und ereignisse.json, Preisänderungen aus pricing-log.json und archive/)
//  - markt/scout.json: höchstens alle 20 Stunden (Gemeindegrenzen mit Einwohnern, Bestand aus latest.json)
//  - markt/regen.json: Regen-Elastizität je Stadt und Art (F34), einmal je Ortstag aus den letzten 42 Tagen von train/ (lib/pulse-markt-regen.js);
//    jede dritte Grafik der Woche (KW durch 3 teilbar) zeigt sie, sobald 5 Städte ein Ergebnis haben
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import * as LZ from '../../lib/pulse-lizenz.js';
import { existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import path from 'node:path';
import * as K from '../../lib/pulse-markt.js';
import * as SV from '../../lib/pulse-schema.js';
import { ZONE } from '../../lib/pulse-zone.js';

const DAY = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE });
const INDEX_SVG_TYPES = ['scooter', 'bike'];
const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

export async function run(ctx) {
  const { DATA, latest, log, now } = ctx;
  const t0 = Date.now(), rd = async (f) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : null);
  const writeIfChanged = async (f, text) => { if (existsSync(f) && (await readFile(f, 'utf8')) === text) return false; await mkdir(path.dirname(f), { recursive: true }); await writeFile(f, text); return true; };
  const notes = [];
  try {
    const today = DAY.format(new Date(now)), month = today.slice(0, 7), prev = K.prevMonth(month);
    const names = Object.fromEntries(Object.entries(latest?.municipalities || {}).map(([a, m]) => [a, m.name || a]));
    const arDir = path.join(DATA, 'archive'), arMonths = existsSync(arDir) ? (await readdir(arDir)).filter(f => /^\d{4}-\d{2}\.json$/.test(f)).map(f => f.slice(0, 7)).sort() : [];
    const arch = {}; const archOf = async (m) => (m in arch ? arch[m] : (arch[m] = arMonths.includes(m) ? await rd(path.join(arDir, `${m}.json`)) : null));
    const merged = async (ms) => { const out = { fields: null, days: {} }; for (const m of ms) { const a = await archOf(m); if (a?.days) { out.fields = a.fields; Object.assign(out.days, a.days); } } return out; };

    // ---------- S7.1 Index und S7.5 Paket des Vormonats ----------
    const idxDir = path.join(DATA, 'index'), listFile = path.join(idxDir, 'index.json'), list = (await rd(listFile)) || { months: [] };
    if (!list.months.some(e => e.month === prev && e.complete) && (await archOf(prev))) {
      const before = await rd(path.join(idxDir, `${K.prevMonth(prev)}.json`));
      const idx = K.monthIndex(await archOf(prev), { month: prev, names, prev: before, complete: true });
      if (idx.rows.length) {
        await mkdir(idxDir, { recursive: true });
        await writeFile(path.join(idxDir, `${prev}.json`), JSON.stringify(SV.withSchema('markt', { ...idx, at: now })));
        for (const ty of INDEX_SVG_TYPES) if (idx.rows.some(r => r.type === ty)) await writeFile(path.join(idxDir, `${prev}-${ty}.svg`), K.indexSvg(idx, { type: ty }));
        const best = LZ.bestVerdicts(ctx.latest?.sources || [], 'kommerziell'), pk = K.openPackage(await archOf(prev), idx, { names, at: now, usable: (ags, op) => best.get(ags)?.get(op) === 'ok' }), pkDir = path.join(DATA, 'offen', prev);
        await mkdir(pkDir, { recursive: true }); for (const [f, text] of Object.entries(pk.files)) await writeFile(path.join(pkDir, f), text);
        const oList = (await rd(path.join(DATA, 'offen', 'index.json'))) || { packages: [] };
        oList.packages = [...oList.packages.filter(p => p.month !== prev), { month: prev, at: now, files: Object.keys(pk.files), rows: pk.rows }].sort((a, b) => (a.month < b.month ? 1 : -1));
        await writeFile(path.join(DATA, 'offen', 'index.json'), JSON.stringify(SV.withSchema('markt', oList)));
        list.months = [...list.months.filter(e => e.month !== prev), { month: prev, complete: true, at: now, days: idx.days.length, rows: idx.rows.length, svg: INDEX_SVG_TYPES.filter(ty => idx.rows.some(r => r.type === ty)) }].sort((a, b) => (a.month < b.month ? 1 : -1));
        await writeFile(listFile, JSON.stringify(SV.withSchema('markt', list)));
        notes.push(`Index und Daten-Paket ${prev} (${idx.rows.length} Zeilen)`);
      }
    }
    // offene Pakete: Verzeichnis auch ohne abgeschlossenen Monat (die Marktseite fragte sonst bei jedem Aufruf ein fehlendes offen/index.json ab, 1.12.2026)
    if (!existsSync(path.join(DATA, 'offen', 'index.json'))) { await mkdir(path.join(DATA, 'offen'), { recursive: true }); await writeFile(path.join(DATA, 'offen', 'index.json'), JSON.stringify(SV.withSchema('markt', { packages: [] }))); }
    // laufender Monat (vorläufig)
    if (await archOf(month)) {
      const idx = K.monthIndex(await archOf(month), { month, names, prev: await rd(path.join(idxDir, `${prev}.json`)), complete: false });
      const { at: _a, ...old } = (await rd(path.join(idxDir, 'laufend.json'))) || {};
      const cur = SV.withSchema('markt', idx); if (JSON.stringify(old) !== JSON.stringify(cur)) { await mkdir(idxDir, { recursive: true }); await writeFile(path.join(idxDir, 'laufend.json'), JSON.stringify({ ...cur, at: now })); }
      if (!list.months.some(e => e.month === month)) { list.months = [{ month, complete: false }, ...list.months.filter(e => e.complete)]; await mkdir(idxDir, { recursive: true }); await writeFile(listFile, JSON.stringify(SV.withSchema('markt', list))); }
    }

    // ---------- F34 Regen-Elastizität (einmal je Ortstag) ----------
    const rFile = path.join(DATA, 'markt', 'regen.json'); let regen = await rd(rFile);
    if (regen?.day !== today || regen?.version !== K.REGEN.version) {
      const tDays = ((await rd(path.join(DATA, 'train', 'index.json')))?.days || []).filter(d => d < today).sort().slice(-K.REGEN.maxDays), compact = [];
      for (const d of tDays) { const f = path.join(DATA, 'train', d.slice(0, 4), `${d}.json.gz`); if (existsSync(f)) compact.push(K.regenDay(JSON.parse(gunzipSync(await readFile(f)).toString('utf8')))); }
      if (compact.length) { regen = { ...SV.withSchema('markt', K.rainElasticity(compact, { names })), day: today, at: now }; await mkdir(path.dirname(rFile), { recursive: true }); await writeFile(rFile, JSON.stringify(regen)); notes.push(`Regen ${regen.rows.length} Städte/Arten aus ${compact.length} Tagen`); }
    }

    // ---------- S7.5 Grafik der Woche ----------
    const wd = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7, lastWeek = K.isoWeek(addDays(today, -wd - 1));
    const gDir = path.join(DATA, 'grafik'), gList = (await rd(path.join(gDir, 'index.json'))) || { weeks: [] };
    const newest = gList.weeks.map(w => w.week).sort().pop() || '';
    // auch bis zu vier ausgelassene Wochen nachholen (28.12.2026: KW 49 bis 51 fehlten, weil zu wenige Tage als voll galten)
    for (const wk of [4, 3, 2, 1, 0].map(b => K.isoWeek(addDays(today, -wd - 1 - 7 * b)))) if (!gList.weeks.some(w => w.week === wk) && (wk === lastWeek || (newest && wk > newest))) {
      const days = K.weekDays(wk), a = await merged([...new Set(days.map(d => d.slice(0, 7)).flatMap(m => [K.prevMonth(m), m]))]);
      const F = Object.fromEntries((a.fields || []).map((f, i) => [f, i])), full = days.filter(d => Object.values(a.days[d] || {}).some(r => K.fullDay(r, F))).length;
      if (full >= 5) {
        const g = wk === lastWeek && +wk.slice(-2) % 3 === 0 && (regen?.rows || []).filter(r => r.effect < 0).length >= K.REGEN.minCities ? K.regenGraphic(regen, lastWeek) : K.weekGraphic(a, wk, { names });
        await mkdir(gDir, { recursive: true }); await writeFile(path.join(gDir, `${wk}.svg`), g.svg);
        gList.weeks = [{ week: wk, theme: g.theme, title: g.title, file: `${wk}.svg`, days: full, at: now }, ...gList.weeks].slice(0, 260);
        await writeFile(path.join(gDir, 'index.json'), JSON.stringify(SV.withSchema('markt', gList)));
        notes.push(`Grafik der Woche ${wk}`);
      }
    }

    // ---------- S7.2/S7.3 Wirkung ----------
    const wFile = path.join(DATA, 'markt', 'wirkung.json'), wPrev = await rd(wFile);
    const series = await rd(path.join(DATA, 'forecast', 'series.json')), ev = (await rd(path.join(DATA, 'ereignisse.json')))?.ereignisse || [];
    const fresh = series ? K.eventEffects(series, ev, { today }) : [], keep = addDays(today, -K.WIRK.keepDays);
    const byKey = new Map((wPrev?.version === K.WIRK.version ? wPrev.events || [] : []).filter(e => e.day >= keep).map(e => [e.key, e])); for (const e of fresh) byKey.set(e.key, e);
    const changes = K.priceChanges(await rd(path.join(DATA, 'pricing-log.json')));
    const pMonths = [...new Set(changes.flatMap(c => [K.prevMonth(c.day.slice(0, 7)), c.day.slice(0, 7), addDays(c.day, 10).slice(0, 7)]))].filter(m => arMonths.includes(m));
    const srcMunis = Object.fromEntries((latest?.sources || []).filter(s => Array.isArray(s.municipalities)).map(s => [s.id, s.municipalities]));
    const prices = K.priceEffects(changes, await merged(pMonths), { srcMunis, today });
    const wDoc = { version: K.WIRK.version, events: [...byKey.values()].sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : a.key < b.key ? -1 : 1)), prices };
    const { at: _w, schemaVersion: _s, ...wOld } = wPrev || {};
    if (JSON.stringify(wOld) !== JSON.stringify(wDoc)) { await mkdir(path.dirname(wFile), { recursive: true }); await writeFile(wFile, JSON.stringify({ ...SV.withSchema('markt', wDoc), at: now })); }

    // ---------- S7.4 Expansions-Scout ----------
    const sFile = path.join(DATA, 'markt', 'scout.json'), sPrev = await rd(sFile);
    if (!sPrev || now - (sPrev.at || 0) > 20 * 3600e3) {
      let feats = ctx.boundaries?.features?.filter(f => f.properties?.pop != null) || [];
      if (!feats.length) { const bDir = path.join(DATA, 'boundaries'); for (const f of existsSync(bDir) ? (await readdir(bDir)).filter(x => /^[A-Z]{2}\.json$/.test(x)) : []) feats = feats.concat((await rd(path.join(bDir, f)))?.features || []); }
      const fleetOf = {}; for (const [k, g] of Object.entries(latest?.groups || {})) { const [a, , ty] = k.split('|'); if (ty === 'car') continue; fleetOf[a] = (fleetOf[a] || 0) + (g.total || 0); }
      if (feats.length) { const sc = K.scout(feats, fleetOf); await mkdir(path.dirname(sFile), { recursive: true }); await writeFile(sFile, JSON.stringify({ ...SV.withSchema('markt', sc), at: now })); notes.push(`Scout ${sc.rows.length} von ${sc.candidates} Gemeinden`); }
    }
    // ---------- U-1 Weiße Flecken je Anbieter (13.12.2026): einmal je ~20 Stunden wie der Scout ----------
    const aFile = path.join(DATA, 'markt', 'anbieter.json'), aPrev = await rd(aFile);
    if (!aPrev || now - (aPrev.at || 0) > 20 * 3600e3) {
      const daily = await rd(path.join(DATA, 'events', 'daily-summary.json')).catch(() => null);
      if (daily && latest?.groups) { const ga = K.opGaps(latest.municipalities || {}, latest.groups, daily, { today }); await mkdir(path.dirname(aFile), { recursive: true }); await writeFile(aFile, JSON.stringify({ ...SV.withSchema('markt', ga), at: now })); notes.push(`Weiße Flecken für ${Object.keys(ga.ops).length} Anbieter`); }
    }
    log(`Markt: ${fresh.length} Ereignis-Schätzungen, ${prices.filter(p => p.status === 'ok').length}/${prices.length} Preis-Schätzungen${notes.length ? `; ${notes.join(', ')}` : ''} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  } catch (e) { log(`Markt: ${e.message}`); }
}
