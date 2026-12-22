// Sammler, Phase „laden“ (22.12.2026): Belegung öffentlicher Ladepunkte je Gemeinde aus der OCPDB von MobiData BW (offen, ohne Konto;
// Echtzeit der Betreiber aus der Mobilithek). Einmal je Stunde, nur Deutschland. Rücksicht auf den öffentlichen Dienst:
//   Stamm  (Ladepunkt → Gemeinde, Klasse): Standorte der Echtzeit-Quellen mit offener Lizenz, je Lauf höchstens STAMM_BUDGET_MS, bis alle da
//          sind; danach einmal am Tag nur geänderte (modified_since). Privat: laden/stamm.json.gz.
//   Lage   je Stunde: nur Ladepunkte, die nicht frei sind (rund ein Siebtel); frei = Bestand − belegt − gestört − unbekannt.
//   Profil je Gemeinde, Klasse, Wochenstunde (laden/profil.json.gz) und Prognose der nächsten 12 Stunden.
// Veröffentlicht: laden/lage.json (Datenvertrag „laden“, schemas/laden.schema.json). LADEN_URL='' schaltet die Phase ab (Tests).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import * as LD from '../../lib/pulse-laden.js';
import * as SV from '../../lib/pulse-schema.js';
import { LAND, ZONE } from '../../lib/pulse-zone.js';

const STAMM_BUDGET_MS = +process.env.LADEN_STAMM_MS || 60000, EVERY_MS = 55 * 60e3, REFRESH_MS = 24 * 3600e3, PROG_H = 12, PROG_TOP = 400;

export async function run(ctx) {
  const { DATA, now, log, UA } = ctx, base = process.env.LADEN_URL ?? LD.LADEN.base;
  if (!base || LAND !== 'DE') return;
  const dir = path.join(DATA, 'laden'), stFile = path.join(dir, 'stamm.json.gz'), prFile = path.join(dir, 'profil.json.gz'), outFile = path.join(dir, 'lage.json');
  let prev = null; try { prev = existsSync(outFile) ? JSON.parse(await readFile(outFile, 'utf8')) : null; } catch { prev = null; }
  if (prev?.at && now - prev.at < EVERY_MS) return;
  const get = async (/** @type {string} */ rel) => {
    const ctrl = new AbortController(), tm = setTimeout(() => ctrl.abort(), 60000);
    try { const r = await fetch(new URL(rel, base), { signal: ctrl.signal, headers: { 'user-agent': UA, accept: 'application/json' } }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(tm); }
  };
  try {
    const t0 = Date.now(), sources = LD.openRealtime((await get('sources?limit=500'))?.items || []);
    if (!sources.length) { log('Laden: keine Echtzeit-Quellen erreichbar'); return; }
    await mkdir(dir, { recursive: true });
    let st = null; try { st = existsSync(stFile) ? JSON.parse(gunzipSync(await readFile(stFile)).toString('utf8')) : null; } catch (e) { log('Laden: Stamm unlesbar, neu:', /** @type {Error} */ (e).message); }
    if (st?.v !== 1) st = { v: 1, evse: {}, src: {} };
    // Stamm: je Quelle Seiten bis zum Ende (offset), dann täglich nur Änderungen; Quellen, die weggefallen sind, bleiben bis zur nächsten vollen Runde
    for (const s of sources) {
      const q = (st.src[s.uid] ||= { offset: 0, done: false, since: null, full: null });
      if (q.done && q.full && now - q.full < REFRESH_MS) continue;
      if (q.done) { q.since = new Date(q.full).toISOString().slice(0, 19) + 'Z'; q.offset = 0; q.done = false; q.full = null; }
      if (q.offset === 0 && !q.started) q.started = now;
      while (Date.now() - t0 < STAMM_BUDGET_MS) {
        const page = await get(`locations?source_uid=${encodeURIComponent(s.uid)}&limit=${LD.LADEN.page}&offset=${q.offset}${q.since ? `&modified_since=${q.since}` : ''}`);
        if (!page) break;
        Object.assign(st, LD.addLocations(st, page.items || []));
        q.offset += (page.items || []).length;
        if (!page.next_path || !(page.items || []).length) { q.done = true; q.full = q.started || now; q.started = null; break; }
      }
      if (Date.now() - t0 >= STAMM_BUDGET_MS) break;
    }
    await writeFile(stFile, gzipSync(JSON.stringify(st)));
    // Lage: alle Ladepunkte mit Status ≠ frei; erste Seite nennt die Gesamtzahl, die übrigen zu viert parallel
    const nonFree = [], q = (/** @type {number} */ off) => `evses?source_uids=${encodeURIComponent(sources.map(s => s.uid).join(','))}&statuses=${LD.LADEN.statuses.join(',')}&limit=${LD.LADEN.page}&offset=${off}`;
    const first = await get(q(0)); if (!first) { log('Laden: Lage nicht erreichbar'); return; }
    const offs = []; for (let o = LD.LADEN.page; o < Math.min(+first.total_count || 0, 200 * LD.LADEN.page); o += LD.LADEN.page) offs.push(o);
    const pages = [first]; for (let i = 0; i < offs.length; i += 4) pages.push(...await Promise.all(offs.slice(i, i + 4).map(o => get(q(o)))));
    if (pages.some(pg => !pg)) { log('Laden: Lage unvollständig, nicht veröffentlicht'); return; }
    for (const pg of pages) for (const e of pg.items || []) nonFree.push({ evse_id: e.evse_id, uid: e.uid, status: e.status });
    const T = LD.tally(st, nonFree);
    let pr = null; try { pr = existsSync(prFile) ? JSON.parse(gunzipSync(await readFile(prFile)).toString('utf8')) : null; } catch { pr = null; }
    // Profil nur für die Gemeinden mit den meisten Ladepunkten (Dateigröße), dazu alle, die schon eins haben
    const size = Object.entries(T).map(([a, g]) => /** @type {[string, number]} */ ([a, Object.values(g).reduce((x, r) => x + r[0], 0)]));
    const big = new Set(size.sort((a, b) => b[1] - a[1]).slice(0, PROG_TOP).map(([a]) => a));
    for (const a of Object.keys(pr?.g || {})) big.add(a);
    pr = LD.updateProfile(pr, Object.fromEntries(Object.entries(T).filter(([a]) => big.has(a))), now, ZONE);
    await writeFile(prFile, gzipSync(JSON.stringify(pr)));
    /** @type {Record<string, Record<string, Array<number|null>>>} */
    const prog = {};
    for (const a of big) for (const cls of LD.LADEN.classes) {
      const F = LD.forecast(pr, a, cls, now, ZONE, LD.rate(T[a]?.[cls]), PROG_H); if (!F.some(f => f.rate != null)) continue;
      (prog[a] ||= {})[cls] = F.map(f => f.rate);
    }
    let weeks = 0; for (const g of Object.values(pr.g || {})) for (const arr of Object.values(/** @type {any} */ (g))) for (const c of arr) if (c && c[1] > weeks) weeks = c[1];
    const done = sources.filter(s => st.src[s.uid]?.full).length;
    const out = SV.withSchema('laden', { at: now, tz: ZONE, quellen: sources.map(s => ({ uid: s.uid, name: s.name, lizenz: s.license, von: s.by })),
      stamm: { ladepunkte: Object.keys(st.evse).length, quellenFertig: done, quellen: sources.length }, sum: LD.summary(T), g: T, prog, profilWochen: weeks });
    await writeFile(outFile, JSON.stringify(out));
    log(`Laden: ${out.stamm.ladepunkte} Ladepunkte im Stamm (${done}/${sources.length} Quellen fertig), ${nonFree.length} nicht frei, ${Object.keys(prog).length} Gemeinden mit Prognose, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  } catch (e) { log('Laden: Fehler', /** @type {Error} */ (e).message); }
}
