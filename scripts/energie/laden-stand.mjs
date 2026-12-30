// Ladestationen veröffentlichen (28.12.2026, aus scripts/collect/32-laden.mjs gelöst): aus Stamm und Meldungen Lage, Profil, Prognose, Standorte und – wenn
// das Register da ist (scripts/energie/) – Strecken, Ausbau-Bedarf und die Datei für die Fahrtplanung. Für Deutschland und Frankreich gleich.
// Schlüssel „DE“ in Profil und Prognose steht für das ganze Land, auch in Frankreich.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import * as LD from '../../lib/pulse-laden.js';
import * as LO from '../../lib/pulse-laden-orte.js';
import * as LP from '../../lib/pulse-laden-plan.js';
import * as ST from '../../lib/pulse-laden-stoer.js';
import * as RG from '../../lib/pulse-register.js';
import * as SV from '../../lib/pulse-schema.js';

const PROG_H = 12, PROG_TOP = 400, VERLAUF_H = 60 * 24;
export const readGz = async (/** @type {string} */ f) => { try { return existsSync(f) ? JSON.parse(gunzipSync(await readFile(f)).toString('utf8')) : null; } catch { return null; } };
export const writeGz = (/** @type {string} */ f, /** @type {any} */ x) => writeFile(f, gzipSync(JSON.stringify(x)));
const put = (/** @type {string} */ f, /** @type {any} */ x) => writeFile(f, JSON.stringify(SV.withSchema('laden', x)));

/** Landessummen je Stunde fortschreiben: { ab: Stunde des ersten Werts, ac|dc|hpc: [Promille belegt | null] } @param {any} prev @param {Record<string, number[]>} sum @param {number} now */
export function verlauf(prev, sum, now) {
  const h = Math.floor(now / 3600e3), out = prev?.ab ? { ab: prev.ab, ac: [...prev.ac], dc: [...prev.dc], hpc: [...prev.hpc] } : { ab: h, ac: [], dc: [], hpc: [] };
  for (const c of LD.LADEN.classes) { const a = /** @type {any} */ (out)[c], i = h - out.ab, r = LD.rate(sum[c]); while (a.length < i) a.push(null); a[i] = r == null ? null : Math.round(r * 1000); }
  const cut = Math.max(0, out.ac.length - VERLAUF_H); if (cut) { out.ab += cut; for (const c of LD.LADEN.classes) /** @type {any} */ (out)[c].splice(0, cut); } return out;
}

/**
 * @param {{ dir: string, st: any, entries: any[], sources: any[], partial?: boolean, done: number, changed: boolean, now: number, tz: string, log: (s: string) => void, gem?: Record<string, any[]>|null, routen?: any[]|null, namen?: Record<string, any[]>|null }} o
 * gem = [Name, Einwohner, …] je Gemeinde (Ausbau), routen = Autobahn-Strecken, namen = fertige Ortsliste statt der aus den Standorten
 */
export async function publishLaden({ dir, st, entries, sources, partial = false, done, changed, now, tz, log, gem = null, routen = null, namen = null }) {
  const t0 = Date.now(), prFile = path.join(dir, 'profil.json.gz'), { g: T, matched, total } = LD.tally(st, entries), known = Object.keys(st.evse).length;
  if (matched < LD.LADEN.minMatch * known) { log(`Laden: Lage unvollständig, nicht veröffentlicht (${matched} von ${known} Ladepunkten im Export zugeordnet)`); return null; }
  let pr = await readGz(prFile);
  // Profil nur für die Gemeinden mit den meisten Ladepunkten (Dateigröße), dazu alle, die schon eins haben
  const size = Object.entries(T).map(([a, g]) => /** @type {[string, number]} */ ([a, Object.values(g).reduce((x, r) => x + r[0], 0)]));
  const big = new Set(size.sort((a, b) => b[1] - a[1]).slice(0, PROG_TOP).map(([a]) => a));
  for (const a of Object.keys(pr?.g || {})) big.add(a);
  big.delete('DE'); const held = pr?.check, SUM = LD.summary(T); pr = LO.seedNational(pr); // Verlauf des Landes läuft als „Gemeinde“ DE mit
  pr = { ...LD.updateProfile(pr, { ...Object.fromEntries(Object.entries(T).filter(([a]) => big.has(a))), DE: /** @type {any} */ (SUM) }, now, tz), check: held };
  /** @type {Record<string, Record<string, Array<number|null>>>} */
  const prog = {};
  for (const a of ['DE', ...big]) for (const cls of LD.LADEN.classes) {
    const cur = LD.rate(a === 'DE' ? /** @type {any} */ (SUM)[cls] : T[a]?.[cls]); if (cur == null) continue;
    const F = LO.outlook(pr, a, cls, now, tz, cur, a === 'DE' ? LO.ORTE.hours : PROG_H); if (F.some(f => f != null)) (prog[a] ||= {})[cls] = F;
  }
  // LD-3 (24.12.2026): Vorhersagen merken und erreichte Stunden vergleichen (nur die größten Gemeinden)
  const top = new Set(size.slice(0, LD.CHECK.top).map(([a]) => a));
  const check = LD.checkForecast(pr.check, T, Object.fromEntries(Object.entries(prog).filter(([a]) => top.has(a))), now);
  pr.check = check; await writeGz(prFile, pr);
  const treffer = LD.checkScore(check);
  let weeks = 0; for (const g of Object.values(pr.g || {})) for (const arr of Object.values(/** @type {any} */ (g))) for (const c of arr) if (c && c[1] > weeks) weeks = c[1];
  const out = /** @type {any} */ ({ at: now, tz, quellen: sources.map(s => ({ uid: s.uid, name: s.name, lizenz: s.license, von: s.by })),
    stamm: { ladepunkte: known, quellenFertig: done, quellen: sources.length }, sum: SUM, g: T, prog, profilWochen: weeks, ...(Object.keys(treffer).length ? { treffer } : {}) });
  // Woche: typischer Verlauf des Landes je Wochenstunde (Mo 0 Uhr = 0) und Niveau der Gemeinden mit eigenem Profil, für die Übersicht „wann ist am wenigsten los“
  const mon = (() => { const w = LD.hourOfWeek(now, tz); return (Math.floor(now / 3600e3) - w) * 3600e3; })();
  out.woche = Object.fromEntries(LD.LADEN.classes.map(c => [c, Array.from({ length: 168 }, (_, i) => { const v = LO.nationalAt(pr, c, mon + i * 3600e3, tz); return v == null ? null : Math.round(v * 1000) / 1000; })]).filter(([, a]) => /** @type {any[]} */ (a).some(v => v != null)));
  out.niveau = Object.fromEntries([...big].map(a => [a, Object.fromEntries(LD.LADEN.classes.map(c => [c, LO.offsetOf(pr, a, c)]).filter(([, v]) => v != null).map(([c, v]) => [c, Math.round(/** @type {number} */ (v) * 1000) / 1000]))]).filter(([, x]) => Object.keys(/** @type {any} */ (x)).length));
  // Standorte je Bundesland (Département) mit Stand jetzt; Namen und Lage der Gemeinden nur, wenn sich der Stamm geändert hat
  const byLand = LO.sitesByLand(st, entries); if (Object.keys(byLand).length) out.betreiber = LO.operatorsAll(byLand);
  // Störungen (30.12.2026, lib/pulse-laden-stoer.js): nur bei vollständigem Stamm, sonst verschiebt jede neue Quelle den Üblich-Wert
  if (!partial) {
    const sFile = path.join(dir, 'stoer.json.gz'), S = ST.updateFaults(await readGz(sFile), T, now), F = ST.faults(S, T); await writeGz(sFile, S);
    const P = F.length ? namen || LO.places(st) : {}; // leere Liste = berechnet, nichts auffällig; Feld fehlt = nicht berechnet
    out.stoer = F.map(x => ({ ...x, name: P[x.ags]?.[0] || x.ags, op: ST.topBroken(byLand, x.ags) })); if (F.length) log(`Laden: ${F.length} Gemeinden mit auffällig vielen Störungen`);
  }
  await put(path.join(dir, 'lage.json'), out);
  const oDir = path.join(dir, 'orte'), sites = Object.values(byLand).reduce((n, x) => n + x.o.length, 0); await mkdir(oDir, { recursive: true });
  for (const [land, x] of Object.entries(byLand)) await put(path.join(oDir, `${land}.json`), { at: now, fertig: !partial, op: x.op, o: x.o });
  const pFile = path.join(dir, 'gemeinden.json'); if (sites && (changed || !existsSync(pFile))) await put(pFile, { at: now, g: namen || LO.places(st) });

  // Planung (nur im eigenen Sammler: dort liegt das Register)
  const reg = await readGz(path.join(dir, 'register.json.gz')); let plan = '';
  if (reg?.sites?.length) {
    const nvFile = path.join(dir, 'niveau.json.gz'), levels = LP.siteLevels(await readGz(nvFile), byLand, pr, now, tz); await writeGz(nvFile, levels);
    const F = LP.fastSites(reg.sites, byLand, levels); await put(path.join(dir, 'schnell.json'), { at: now, stand: reg.stand, ...F });
    if (routen?.length) await put(path.join(dir, 'strecken.json'), { at: now, stand: reg.stand, r: routen.map(r => ({ ...LP.corridor(r, F.o), linie: r.linie })) });
    if (gem) { const S = RG.stockOf(reg.sites), N = LP.needs(gem, S, pr), sum = [0, 1, 2].map(c => Object.values(S).reduce((x, v) => x + v[c], 0)); await put(path.join(dir, 'ausbau.json'), { at: now, stand: reg.stand, quelle: reg.quelle, bestand: sum, ...N, ...(reg.zubau ? { zubau: RG.growth(reg.zubau, String(reg.stand).slice(0, 7), sum) } : {}) }); }
    plan = `, ${F.o.length} Schnelllade-Standorte${routen?.length ? `, ${routen.length} Strecken` : ''}`;
  }
  const vFile = path.join(dir, 'verlauf.json'); let v = null; try { v = JSON.parse(await readFile(vFile, 'utf8')); } catch { v = null; } await put(vFile, { at: now, ...verlauf(v, SUM, now) });
  log(`Laden: ${known} Ladepunkte im Stamm (${done}/${sources.length} Quellen fertig), ${matched} zugeordnet (${total} Einträge), ${Object.keys(prog).length} Gemeinden mit Prognose, ${sites} Standorte${partial ? ' (Aufbau läuft)' : ''}${plan}, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  return out;
}
