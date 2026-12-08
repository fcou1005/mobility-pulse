// Sammler, Teil der Phase „ereignisse“ (8.12.2026): Fahrtbeginne und -enden je Stunde im Umkreis von 500 m um die Veranstaltungsorte (Summe der 250-m-Zellen
// um den Ort, lib/pulse-event-places.js cellsNear; Zählung wie die Zellen der Disposition, ohne Autos). Der laufende Tag liegt privat
// (TRACK_DIR/orte-stunden-work.json.gz); nach Tagesende erscheint cells-orte/<Tag>.json mit Stunden unter CELL_MIN (3) Fahrten unterdrückt (wie M-11).
// venueEffects (Wirkung je Ort) rechnet damit stundengenau statt in den 3–6 Stunden breiten Tageszeit-Bändern. Ohne TRACK_DIR: aus.
import { readFile, writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import * as EP from '../../lib/pulse-event-places.js';
import { CELL_MIN } from '../../lib/pulse-track.js';

export const ORTE_STUNDEN = Object.freeze({ keepDays: 30, minCap: 5000 });

/** Veröffentlichung eines abgeschlossenen Tags @param {string} DATA @param {any} w */
export async function publishVenueHours(DATA, w) {
  const dir = path.join(DATA, 'cells-orte'); let hidden = 0;
  const pub = (/** @type {Record<string, number[]>} */ src) => { const out = /** @type {Record<string, number[]>} */ ({});
    for (const [vid, a] of Object.entries(src || {})) { const o = a.map((/** @type {number} */ x) => { if (x > 0 && x < CELL_MIN) { hidden += x; return 0; } return x; }); if (o.some((/** @type {number} */ x) => x > 0)) out[vid] = o; }
    return out; };
  const venues = pub(w.h), ankunft = pub(w.e); // ankunft = Fahrtenden je Ortsstunde (seit 8.12.2026, Anreise je Ort)
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${w.day}.json`), JSON.stringify({ day: w.day, radiusM: EP.PLACES.radiusM, minCount: CELL_MIN, hidden, runs: w.runs || 0, hinweis: 'Fahrtbeginne (venues) und Fahrtenden (ankunft) je Ortsstunde im Umkreis des Veranstaltungsorts (Summe der 250-m-Zellen); Stunden unter minCount unterdrückt (Summe in hidden)', venues, ...(w.e && w.eFull ? { ankunft } : {}) }));
  for (const f of (await readdir(dir)).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -ORTE_STUNDEN.keepDays)) await rm(path.join(dir, f));
}

/**
 * Je Lauf: die Fahrtbeginne und -enden dieses Laufs (tr.cells: Gemeinde → Zelle → Zähler, [0] = Fahrtbeginne, [1] = Fahrtenden) je Ort zur Ortsstunde addieren.
 * @param {{ DATA: string, TRACK_DIR: string|null, log: (s: string) => void }} ctx @param {{ tr: any }} o
 */
export async function venueHours(ctx, { tr }) {
  const { DATA, TRACK_DIR, log } = ctx; if (!TRACK_DIR || !tr?.day) return;
  try {
    const work = path.join(TRACK_DIR, 'orte-stunden-work.json.gz');
    let w = existsSync(work) ? JSON.parse(gunzipSync(await readFile(work)).toString('utf8')) : null;
    if (w && w.day !== tr.day) { await publishVenueHours(DATA, w); w = null; }
    if (!w) {
      const vf = path.join(DATA, 'veranstaltungen.json'), vd = existsSync(vf) ? JSON.parse(await readFile(vf, 'utf8')) : null, cells = /** @type {Record<string, string[]>} */ ({});
      for (const v of vd?.venues || []) if (Number.isFinite(v.lat) && Number.isFinite(v.lon) && (v.cap || 0) >= ORTE_STUNDEN.minCap) cells[v.id] = EP.cellsNear(v.lat, v.lon);
      w = { day: tr.day, cells, h: {}, e: {}, eFull: true, runs: 0 };
    }
    w.e ??= {}; // Fahrtenden seit 8.12.2026; ein angebrochener Tag (Arbeitsdatei ohne e, eFull fehlt) erscheint ohne ankunft – sonst zöge er die Grundlinie herunter
    if (!tr.gap) {
      const starts = new Map(), ends = new Map(); for (const m of tr.cells?.values?.() || []) for (const [c, a] of m) { if (a?.[0] > 0) starts.set(c, (starts.get(c) || 0) + a[0]); if (a?.[1] > 0) ends.set(c, (ends.get(c) || 0) + a[1]); }
      if (starts.size || ends.size) for (const [vid, cs] of Object.entries(w.cells)) { let s = 0, n = 0; for (const c of cs) { s += starts.get(c) || 0; n += ends.get(c) || 0; }
        if (s) ((w.h[vid] ??= new Array(24).fill(0)))[tr.hour] += s; if (n) ((w.e[vid] ??= new Array(24).fill(0)))[tr.hour] += n; }
      w.runs++;
    }
    await writeFile(work, gzipSync(JSON.stringify(w)));
  } catch (e) { log(`Orte je Stunde: ${/** @type {any} */ (e)?.message || e}`); }
}
