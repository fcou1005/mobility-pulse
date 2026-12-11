// Sammler (Phase ereignisse): Wettbewerb je Zelle (11.12.2026, S-9 der Arbeitsliste, lib/pulse-track-run.js cellOps).
// Je Tag und Gemeinde, Zelle (250 m) und Anbieter: verfügbare Fahrzeuge (Summe über die Läufe) und Fahrtbeginne, ohne Autos; Zustand 14 Tage im
// privaten Cache. Veröffentlicht je Gemeinde (ops-input/wettbewerb/<AGS>.json): diese Woche (letzte 7 Tage) gegen die Woche davor – mittlerer
// Bestand je Anbieter und Fahrtbeginne; Fahrtbeginne unter 3 je Zelle, Anbieter und Woche als null (wie die Zelldateien, minCount 3).
// Nur Zellen mit mindestens 1 Fahrzeug im Mittel, höchstens 400 je Gemeinde (meiste Fahrzeuge).
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';

export const WB = Object.freeze({ version: 1, keepDays: 14, week: 7, minAvg: 1, minStarts: 3, maxCells: 400 });
const r1 = (x) => Math.round(x * 10) / 10;

/** Tageszustand fortschreiben: st.d[Tag] = { n: Läufe, k: { 'AGS|Zelle|Anbieter': [präsent, Starts] } } */
export function addRun(st, cellOps, day) {
  const d = (st.d[day] ??= { n: 0, k: {} }); d.n++;
  for (const [k, a] of cellOps || []) { const x = (d.k[k] ??= [0, 0]); x[0] += a[0]; x[1] += a[1]; }
  for (const k of Object.keys(st.d).sort().slice(0, -WB.keepDays)) delete st.d[k];
  return st;
}

/**
 * Dokument je Gemeinde: { ags, days: [diese Woche, Woche davor] (je [von, bis]), fields, rows: [Zelle, Anbieter, Bestand, Bestand Vorwoche, Starts, Starts Vorwoche] }.
 * Bestand = Summe präsent ÷ Läufe der Woche; Woche ohne Läufe = null. Rückgabe Map AGS → Dokument.
 */
export function weekDocs(st, today) {
  const days = Object.keys(st.d).filter(d => d <= today).sort(), cur = days.slice(-WB.week), prev = days.slice(-2 * WB.week, -WB.week);
  const agg = (list) => { const m = new Map(); let n = 0; for (const d of list) { const D = st.d[d]; n += D.n; for (const [k, a] of Object.entries(D.k)) { const x = m.get(k) || [0, 0]; x[0] += a[0]; x[1] += a[1]; m.set(k, x); } } return { m, n }; };
  const A = agg(cur), B = agg(prev), by = new Map();
  for (const k of new Set([...A.m.keys(), ...B.m.keys()])) {
    const [ags, cell, op] = k.split('|'), a = A.m.get(k) || [0, 0], b = B.m.get(k) || [0, 0], av = A.n ? a[0] / A.n : null, bv = B.n ? b[0] / B.n : null;
    let g = by.get(ags); if (!g) by.set(ags, g = new Map()); let c = g.get(cell); if (!c) g.set(cell, c = []); c.push([cell, op, av == null ? null : r1(av), bv == null ? null : r1(bv), A.n ? (a[1] >= WB.minStarts ? a[1] : null) : null, B.n ? (b[1] >= WB.minStarts ? b[1] : null) : null]);
  }
  const out = new Map();
  for (const [ags, g] of by) {
    const cells = [...g.values()].map(rows => ({ rows, tot: rows.reduce((s, r) => s + (r[2] || 0), 0) })).filter(c => c.tot >= WB.minAvg).sort((x, y) => y.tot - x.tot).slice(0, WB.maxCells);
    if (cells.length) out.set(ags, { ags, days: [[cur[0] ?? null, cur.at(-1) ?? null], [prev[0] ?? null, prev.at(-1) ?? null]], runs: [A.n, B.n], fields: ['zelle', 'anbieter', 'bestand', 'bestand_vorwoche', 'starts', 'starts_vorwoche'], rows: cells.flatMap(c => c.rows) });
  }
  return out;
}

/** Lauf: Zustand fortschreiben, Dateien schreiben (nur Gemeinden in keep), alte entfernen. @param {any} ctx @param {{ cellOps: Map<string, number[]>, day: string, keep: (ags: string) => boolean, schemaVersion: string }} o */
export async function wettbewerbRun(ctx, { cellOps, day, keep, schemaVersion }) {
  const { TRACK_DIR, DATA, now, log } = ctx; if (!TRACK_DIR || !cellOps) return 0;
  const file = path.join(TRACK_DIR, 'wettbewerb.json.gz'); let st = null;
  try { st = existsSync(file) ? JSON.parse(gunzipSync(await readFile(file)).toString('utf8')) : null; } catch { st = null; }
  if (st?.v !== WB.version) st = { v: WB.version, d: {} };
  addRun(st, cellOps, day); await writeFile(file, gzipSync(JSON.stringify(st)));
  const dir = path.join(DATA, 'ops-input', 'wettbewerb'); await mkdir(dir, { recursive: true });
  const docs = weekDocs(st, day), written = new Set();
  for (const [ags, d] of docs) { if (!keep(ags)) continue; await writeFile(path.join(dir, `${ags}.json`), JSON.stringify({ schemaVersion, at: now, ...d })); written.add(`${ags}.json`); }
  for (const f of (await readdir(dir)).filter(f => /^\d{8}\.json$/.test(f) && !written.has(f))) await rm(path.join(dir, f), { force: true });
  log(`Wettbewerb je Zelle: ${written.size} Gemeinden, ${Object.keys(st.d).length} Tage im Zustand`);
  return written.size;
}
