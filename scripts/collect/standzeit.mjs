// Sammler (Phase ereignisse): Selbstprüfung und Lernen der Standzeit-Prognose (11.12.2026, S-2, lib/pulse-ops-standzeit.js).
// Je Lauf eine Stichprobe verfügbarer Fahrzeuge mit bekannter Standzeit: Chance auf eine Ausleihe in 4 und 12 Std. vorhersagen und vormerken;
// nach Ablauf nachsehen, ob sich das Fahrzeug bewegt hat (Verfolgung: letzte Bewegung später als beim Vormerken, oder nicht mehr im Bestand,
// während seine Quelle liefert). Daraus je Standzeit-Klasse ein Faktor (nur 4 Std.) und die Prüfwerte für ops-input/index.json.
// Die Vormerkungen tragen die gesalzenen Schlüssel der Verfolgung und liegen nur im privaten Cache (TRACK_DIR); ohne ihn entfällt das Lernen.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import * as SZ from '../../lib/pulse-ops-standzeit.js';

export const STZ_RUN = Object.freeze({ sample: 600, halfLifeDays: 14, minEval: 200, lateMin: 30 });
const r3 = (x) => Math.round(x * 1000) / 1000, r4 = (x) => Math.round(x * 1e4) / 1e4;

/**
 * @param {any} ctx @param {{ cellsOf: (ags: string) => any[], vehicles: any[], tr: any, vkey: (op: string, id: string) => string, idleOk: (v: any, e: any) => boolean, now: number }} o
 * Rückgabe Feld standzeit für ops-input/index.json oder null
 */
export async function standzeitRun(ctx, { cellsOf, vehicles, tr, vkey, idleOk, now }) {
  const { TRACK_DIR, log } = ctx; if (!TRACK_DIR) return null;
  const file = path.join(TRACK_DIR, 'standzeit.json.gz');
  let st = null; try { st = existsSync(file) ? JSON.parse(gunzipSync(await readFile(file)).toString('utf8')) : null; } catch { st = null; }
  if (st?.v !== SZ.STZ.version) st = { v: SZ.STZ.version, at: null, pend: [], sums: {}, ev: {} };
  st.ob ??= {}; st.evOp ??= {}; // je Anbieter und Band bzw. je Anbieter (12.12.2026, N-8)
  const f = st.at != null ? 0.5 ** (Math.max(0, now - st.at) / (STZ_RUN.halfLifeDays * 86400e3)) : 1, decay = (a) => { for (let i = 0; i < a.length; i++) a[i] = r3(a[i] * f); };
  for (const a of [...Object.values(st.sums), ...Object.values(st.ev), ...Object.values(st.ob), ...Object.values(st.evOp)]) decay(a);
  // nachsehen: fällig ab at0 + h, Quelle muss in diesem Lauf liefern; zu spät (Lauf ausgefallen) zählt nicht
  const present = new Set(), srcOk = new Set(); for (const v of vehicles) { present.add(vkey(v.operator, v.rawId)); srcOk.add(v.sourceId); }
  const keep = []; let checked = 0;
  for (const x of st.pend) {
    const [k, src, at0, end0, h, cls, rate, p, pc, op, fac] = x, due = at0 + h * 3600e3;
    if (now < due) { keep.push(x); continue; } if (now > due + STZ_RUN.lateMin * 60e3 || !srcOk.has(src)) continue;
    const e = tr.state.v[k], y = !present.has(k) || !e || e[8] > end0 ? 1 : 0; checked++;
    if (h === SZ.STZ.hours[0]) { const s = (st.sums[cls] ??= [0, 0, 0]); s[0]++; s[1] = r4(s[1] + rate); s[2] += y;
      // je Anbieter und Band: wirksame Rate ohne die Korrektur selbst (Klassenfaktor × Rate), Prüfwerte je Anbieter (ab Vormerkungen mit Anbieter)
      if (op != null) { const o = (st.ob[`${op}|${SZ.bandAt(at0)}`] ??= [0, 0, 0]); o[0]++; o[1] = r4(o[1] + rate * (fac ?? 1)); o[2] += y; const e = (st.evOp[op] ??= [0, 0, 0, 0]); e[0]++; e[1] = r4(e[1] + (p - y) ** 2); e[2] = r4(e[2] + p); e[3] += y; } }
    const ev = (st.ev[h] ??= [0, 0, 0, 0, 0]); ev[0]++; ev[1] = r4(ev[1] + (p - y) ** 2); ev[2] = r4(ev[2] + (pc - y) ** 2); ev[3] = r4(ev[3] + p); ev[4] += y;
  }
  // vormerken: Stichprobe verfügbarer Fahrzeuge mit Standzeit, Raten je Gemeinde einmal
  const factors = SZ.learnFactors(st.sums), opBand = SZ.learnOpBand(st.ob), doc = { factors, opBand }, rates = new Map(), pool = [];
  for (const v of vehicles) { if (v.disabled || v.reserved || !v.ags || v.type === 'car') continue; const k = vkey(v.operator, v.rawId), e = tr.state.v[k]; if (e && idleOk(v, e)) pool.push([v, k, e]); }
  for (let i = 0; i < Math.min(STZ_RUN.sample, pool.length); i++) {
    const j = i + Math.floor(Math.random() * (pool.length - i)); [pool[i], pool[j]] = [pool[j], pool[i]]; const [v, k, e] = pool[i];
    let R = rates.get(v.ags); if (R === undefined) rates.set(v.ags, R = SZ.rentRates(cellsOf(v.ags), v.ags)); if (!R) continue;
    const idle = (now - e[8]) / 60e3, cls = SZ.standzeitCls(idle), fac = SZ.factorOf(doc, idle, v.operator, now), fc = SZ.factorOf(doc, idle);
    for (const h of SZ.STZ.hours) {
      const m = SZ.rentChance(R, v.lat, v.lon, now, h, fac), c = SZ.rentChance({ cells: new Map(), city: R.city }, v.lat, v.lon, now, h, 1);
      keep.push([k, v.sourceId, now, e[8], h, cls, r4(m.rate), r4(m.p), r4(c.p), v.operator, fc]);
    }
  }
  st.pend = keep; st.at = now; await writeFile(file, gzipSync(JSON.stringify(st)));
  const evOut = {}; for (const h of SZ.STZ.hours) { const a = st.ev[h]; if (a && a[0] >= STZ_RUN.minEval) evOut[`h${h}`] = { n: Math.round(a[0]), p: r3(a[3] / a[0]), moved: r3(a[4] / a[0]), brier: r4(a[1] / a[0]), brierCity: r4(a[2] / a[0]), better: a[1] <= 0.98 * a[2] }; }
  log(`Standzeit-Prognose: ${checked} Vormerkungen nachgesehen, ${keep.length} offen, Faktoren je Klasse ${factors.map(x => x ?? '–').join(' / ')}${evOut.h4 ? `, 4 Std.: Brier ${evOut.h4.brier} (Stadtwert ${evOut.h4.brierCity})` : ''}`);
  const evOps = {}; for (const [op, a] of Object.entries(st.evOp)) if (a[0] >= STZ_RUN.minEval) evOps[op] = { n: Math.round(a[0]), p: r3(a[2] / a[0]), moved: r3(a[3] / a[0]), brier: r4(a[1] / a[0]) };
  if (Object.keys(opBand).length) log(`Standzeit-Prognose je Anbieter und Band: ${Object.keys(opBand).length} Korrekturen, ${Object.keys(evOps).length} Anbieter mit Prüfwerten`);
  return { version: SZ.STZ.version, hours: SZ.STZ.hours, cls: SZ.STZ.cls, factors, opBand, eval: Object.keys(evOut).length ? evOut : null, evalOps: Object.keys(evOps).length ? evOps : null };
}
