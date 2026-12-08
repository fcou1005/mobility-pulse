// Sammler, Phasen „welt-start“ und „welt“ (Länder, seit 28.11.2026 mit vollem Sammler je Land): jedes Land läuft als eigener Prozess
// (scripts/land.mjs → scripts/collect.mjs mit eigenem Datenstand laender/<CC>/), parallel zum deutschen Lauf und mit niedrigerer Priorität.
// „welt-start“ stößt sie gleich nach dem Start an, „welt“ wartet am Ende höchstens bis zur Frist (WELT.budgetMs ab Start) und schreibt
// welt/index.json (Überblick aller Länder). Ein abgestürztes oder hängendes Land trifft nur sich selbst. Ein Land startet nur, wenn seine
// zuletzt gemessene Laufzeit noch in die Frist passt; was nicht drankommt, steht im nächsten Lauf vorn (ältester Stand zuerst).
// WELT=0 schaltet ab; WELT_LAENDER=FR,JP beschränkt (Tests); WELT_BUDGET_MS überschreibt die Frist; WELT_CSV: systems.csv (Datei oder URL).
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { landsWeekPush } from './wochenbericht.mjs';
import { existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import * as W from '../../lib/pulse-welt.js';
import * as SV from '../../lib/pulse-schema.js';
import { fetchLimited } from '../../lib/pulse-core-base.js';

/** Länder anstoßen (kehrt sofort zurück; ctx.weltJob = Versprechen auf die Ergebnisse) @param {any} ctx */
export async function start(ctx) {
  const { DATA, ROOT, TRACK_DIR, log, UA } = ctx;
  if (process.env.WELT === '0') return;
  const t0 = Date.now(), budget = +process.env.WELT_BUDGET_MS || W.WELT.budgetMs, deadline = t0 + budget;
  let text = '', csvFile = '';
  try {
    const src = process.env.WELT_CSV || (existsSync(path.join(ROOT, 'data', 'cache', 'systems.csv')) ? path.join(ROOT, 'data', 'cache', 'systems.csv') : W.WELT.csvUrl);
    text = /^https?:/.test(src) ? await fetchLimited(src, { timeout: 30000, max: 20e6, headers: { 'user-agent': UA } }) : await readFile(src, 'utf8');
    csvFile = /^https?:/.test(src) ? path.join(TRACK_DIR || path.join(DATA, '..'), 'systems-laender.csv') : src;
    if (/^https?:/.test(src)) await writeFile(csvFile, text);
  } catch (e) { log('Länder: Verzeichnis nicht lesbar:', e.message); return; }
  const cat = W.catalogByCountry(text), only = (process.env.WELT_LAENDER || '').split(',').map(x => x.trim().toUpperCase()).filter(Boolean);
  let ix = null; try { ix = JSON.parse(await readFile(path.join(DATA, 'welt', 'index.json'), 'utf8')); } catch { ix = null; }
  const lastAt = Object.fromEntries((ix?.countries || []).map((/** @type {any} */ c) => [c.land, c.at || 0]));
  const lastMs = Object.fromEntries((ix?.countries || []).map((/** @type {any} */ c) => [c.land, c.ms || 0]));
  const queue = Object.keys(cat).filter(cc => !only.length || only.includes(cc)).sort((a, b) => (lastAt[a] || 0) - (lastAt[b] || 0) || cat[b].length - cat[a].length);
  /** @type {any[]} */
  const results = [];
  const one = (/** @type {string} */ cc) => new Promise((resolve) => {
    const t1 = Date.now(); let out = '', done = false;
    const env = { ...process.env, DATA_DIR: DATA, TRACK_DIR: TRACK_DIR || path.join(DATA, '..', 'track-laender'), LAND_CSV: csvFile };
    const p = spawn(process.execPath, [path.join(ROOT, 'scripts', 'land.mjs'), cc, '--deadline', String(deadline)], { env, stdio: ['ignore', 'pipe', 'inherit'] });
    const kill = setTimeout(() => { if (!done) { log(`Länder: ${cc} nach Frist beendet`); p.kill('SIGKILL'); } }, Math.max(1000, deadline - Date.now() + 40e3));
    p.stdout.on('data', (d) => { out += d; });
    p.on('close', (code) => {
      done = true; clearTimeout(kill);
      let r = null; try { r = JSON.parse(out.trim().split('\n').pop() || 'null'); } catch { r = null; }
      results.push({ land: cc, code, ms: Date.now() - t1, ...(r || {}), error: r?.error || (code === 0 ? null : `Prozess endete mit ${code ?? 'Abbruch'}`) }); resolve(null);
    });
  });
  // starten, solange die zuletzt gemessene Laufzeit (+20 %, ohne Messung 120 s, höchstens die halbe Frist) vor der Frist endet
  const worker = async () => { for (let cc = queue.shift(); cc; cc = queue.shift()) { if (Date.now() + Math.min(budget / 2, Math.max(20e3, (lastMs[cc] || 120e3) * 1.2)) > deadline) { results.push({ land: cc, skipped: true }); continue; } await one(cc); } };
  ctx.weltJob = { deadline, t0, cat, results, done: Promise.all(Array.from({ length: W.WELT.procConcurrency }, worker)) };
}

/** auf die Länder warten (höchstens bis Frist + 45 s) und welt/index.json schreiben @param {any} ctx */
export async function run(ctx) {
  const job = ctx.weltJob; if (!job) return;
  const { DATA, log } = ctx;
  const w0 = Date.now(); let tm = null; await Promise.race([job.done, new Promise(r => { tm = setTimeout(r, Math.max(0, job.deadline - Date.now() + 45e3)); })]); clearTimeout(tm); // Zeitgeber weg, sonst wartet der Prozess bis zur Frist
  ctx.weltWaitMs = Date.now() - w0; // Warten auf die Länder zählt nicht zur Laufzeit des deutschen Sammlers (runs.json, status.json, Issue „laufzeit“)
  try {
    const dir = path.join(DATA, 'welt'); await mkdir(dir, { recursive: true });
    // Stufe 1 (bis 28.11.2026) schrieb welt/<CC>/…; die Länder haben jetzt einen vollen Datenstand unter laender/<CC>/
    for (const e of await readdir(dir, { withFileTypes: true })) if (e.isDirectory() && /^[A-Z]{2}$/.test(e.name)) await rm(path.join(dir, e.name), { recursive: true, force: true });
    let old = null; try { old = JSON.parse(await readFile(path.join(dir, 'index.json'), 'utf8')); } catch { old = null; }
    const prev = new Map((old?.countries || []).map((/** @type {any} */ c) => [c.land, c]));
    /** @type {any[]} */
    const countries = [];
    for (const cc of Object.keys(job.cat).sort()) {
      const r = job.results.find((/** @type {any} */ x) => x.land === cc), p = prev.get(cc);
      if (!r || r.skipped || !r.at) { countries.push(p ? { ...p, ranNow: false, ...(r && !r.skipped && r.error ? { error: r.error } : {}) } : { land: cc, region: W.regionOf(cc), tz: W.COUNTRIES[cc], listed: job.cat[cc].length, at: null, ranNow: false, ...(r?.error ? { error: r.error } : {}) }); continue; }
      countries.push({ land: cc, region: W.regionOf(cc), tz: W.COUNTRIES[cc], listed: r.listed ?? job.cat[cc].length, ok: r.live, failed: r.failed, at: r.at, ms: r.ms,
        avail: r.avail, stations: r.stations, cities: r.cities, ops: r.ops, types: r.types || {}, ...(r.grenzen ? { grenzen: r.grenzen } : {}), pt: r.pt ?? null, use: r.use ?? null, error: r.error || null, ranNow: true });
    }
    // Deutschland (dieser Lauf, latest.json der Wurzel) für den Überblick
    try {
      const de = JSON.parse(await readFile(path.join(DATA, 'latest.json'), 'utf8')), tot = Object.entries(de.totals || {}), bs = de.counts?.byStatus || {};
      const munis = Object.values(de.municipalities || {}).filter((/** @type {any} */ m) => Object.keys(m.operators || {}).length), ops = new Set(munis.flatMap((/** @type {any} */ m) => Object.keys(m.operators || {})));
      countries.unshift({ land: 'DE', region: 'eu', tz: 'Europe/Berlin', listed: de.counts?.sources ?? 0, ok: (bs.live || 0) + (bs.delayed || 0), failed: (bs.error || 0) + (bs.gone || 0), at: de.at, ms: de.runMs ?? 0,
        avail: tot.reduce((a, [, v]) => a + (+(/** @type {any} */ (v)?.available) || 0), 0), stations: +(de.counts?.stations ?? 0), cities: munis.length, ops: ops.size,
        types: Object.fromEntries(tot.map(([k, v]) => [k, +(/** @type {any} */ (v)?.available) || 0]).filter(([, n]) => +n > 0)), pt: await ptDe(DATA), use: await useDe(DATA), error: null, ranNow: true });
    } catch { /* ohne deutschen Stand: Überblick ohne Deutschland */ }
    const ran = job.results.filter((/** @type {any} */ x) => !x.skipped), errs = ran.filter((/** @type {any} */ x) => x.code !== 0);
    await writeFile(path.join(dir, 'index.json'), JSON.stringify(SV.withSchema('welt', { version: W.WELT.version, at: Date.now(), source: W.WELT.csvUrl, ms: Date.now() - job.t0, ran: ran.length, failedProcs: errs.length, countries })));
    await landsWeekPush(ctx, Object.keys(job.cat)); // Wochenberichte der Länder als ein Push (8.12.2026)
    log(`Länder: ${ran.length} von ${Object.keys(job.cat).length} gelaufen${errs.length ? `, ${errs.length} mit Fehler (${errs.map((/** @type {any} */ x) => x.land).join(', ')})` : ''}, ${countries.reduce((a, c) => a + (c.avail || 0), 0)} Fahrzeuge verfügbar`);
  } catch (e) { log('Länder: Index nicht geschrieben:', e.message); }
}

/** Auslastung Deutschland (W.usageOf) aus events/daily-summary.json der Wurzel */
async function useDe(/** @type {string} */ DATA) {
  try { return W.usageOf(JSON.parse(await readFile(path.join(DATA, 'events', 'daily-summary.json'), 'utf8')), new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date())); } catch { return null; }
}
/** ÖPNV Deutschland für den Überblick: Städte mit Halten heute aus oepnv/index.json der Wurzel */
async function ptDe(/** @type {string} */ DATA) {
  try { const ix = JSON.parse(await readFile(path.join(DATA, 'oepnv', 'index.json'), 'utf8')); return { source: 'gtfs.de (DELFI e. V., CC BY-SA 4.0)', cities: Object.values(ix.cities || {}).filter((/** @type {any} */ r) => (r?.[1] || 0) > 0).length, at: ix.at ?? null }; } catch { return null; }
}
