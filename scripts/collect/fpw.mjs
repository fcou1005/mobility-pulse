// Sammler (Phase oepnv): Fahrplanwechsel-Vergleich (12.12.2026, N-3 der Arbeitsliste, lib/pulse-oepnv-fpw.js).
// Solange das Fahrplanfenster Werktage vor und nach dem Wechsel enthält, wird der Vergleich je Gemeinde neu gerechnet und im Zwischenspeicher gemerkt
// (TRACK_DIR/oepnv-fpw<sfx>.json.gz); veröffentlicht wird er bis keepDays Tage nach dem Wechsel, mit der Wirkung auf Sharing, sobald gemessen.
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';
import * as FW from '../../lib/pulse-oepnv-fpw.js';

/**
 * stops (12.12.2026, P-2): (Map AGS → Linienschlüssel) → Map AGS → [[Name, lat, lon, Abfahrten]] (lib/pulse-oepnv-einschr.js einStops) – die meistbedienten Halte
 * der Linien, die entfallen oder seltener fahren, als Feld halte (Ziele der Disposition). Rückgabe (AGS) → Feld fahrplanwechsel; .all = alle Vergleiche (Feed).
 * seen (12.12.2026, Q-1): Map AGS → Linien mit Echtzeit-Halten in diesem Lauf. Ab dem Wechsel: Nachher aus jedem neueren Fahrplan neu, Linien mit Echtzeit
 * nicht als entfallen; Feld korrigiert = [[Linie, 'echtzeit' | 'fahrplan']] für Linien, die die erste Fassung als entfallen nannte.
 * gaps (13.12.2026, V-1): Map AGS → { art: 'fahrplan' (Anteil der Echtzeit-Fahrten im Fahrplan, planDoc) | 'vorwoche' (Echtzeit-Halte gegen die Vorwoche,
 * rtDrop), anteil } für Gemeinden mit Datenlücke (lib/pulse-oepnv-rt.js).
 * Dort sind „entfallene“ Linien unsicher: Feld luecke, keine Halte als Ziele der Disposition, einmal ein Feed-Eintrag (fpwAlarms).
 * @param {any} ctx @param {{ einC: Map<string, Map<string, number[]>>|null, day0: string|null, skip: Set<number>, today: string, sfx: string, stops?: (want: Map<string, Set<string>>) => Map<string, any[][]>, seen?: Map<string, Set<string>>, gaps?: Map<string, { art: string, anteil: number }> }} o
 */
export async function fpwRun(ctx, { einC, day0, skip, today, sfx, stops, seen = new Map(), gaps = new Map() }) {
  const file = ctx.TRACK_DIR ? path.join(ctx.TRACK_DIR, `oepnv-fpw${sfx}.json.gz`) : null; let st = null;
  try { st = file && existsSync(file) ? JSON.parse(gunzipSync(await readFile(file)).toString('utf8')) : null; } catch { st = null; }
  // V-1: Zustand im alten Format (v1, vor Q-1 geschrieben – am 12.12. um 01:07 UTC; danach ersetzte ihn kein Lauf, weil das Fenster weniger Werktage
  // vorher hatte, und Q-1 lief nie). Vorher und die erste Liste entfallener Linien aus den gemeldeten Zeilen; Linien außerhalb der Zeilen gelten als
  // unverändert, die Summe vorher bleibt die gemeldete (teil = Summe).
  if (st?.tag && st.by && !st.vor) { const m = FW.fpwMigrate(st); st = m; ctx.log(`ÖPNV-Fahrplanwechsel: Zustand aus dem alten Format übernommen (${Object.keys(st.by).length} Gemeinden, Vorher aus den gemeldeten Zeilen)`); }
  if (einC && day0) {
    const by = {}, vor = {}, aft = {}; let tag = null; for (const [g, lines] of einC) { const d = FW.fpwDoc(lines, day0, skip); if (d) { vor[g] = d.vor; aft[g] = d.aft; delete d.vor; delete d.aft; by[g] = d; tag = d.tag; } }
    if (stops && tag) try { const want = new Map(); for (const [g, d] of Object.entries(by)) { const k = FW.fpwCutKeys(d, einC.get(g)?.keys() || []); if (k.size) want.set(g, k); } for (const [g, h] of stops(want)) by[g].halte = h; } catch (e) { ctx.log(`ÖPNV-Fahrplanwechsel (Halte): ${/** @type {any} */ (e).message}`); }
    // derselbe Wechsel: nur ersetzen, wenn mindestens so viele Werktage vorher im Fenster sind (der Fahrplan rückt täglich vor, vorher wird kürzer)
    const nb = Math.max(0, ...Object.values(by).map((/** @type {any} */ d) => d.vorher.length));
    if (tag && (!st || st.tag < tag || (st.tag === tag && nb >= (st.nb ?? 0)))) {
      const weg0 = st?.tag === tag && st.weg0 ? st.weg0 : Object.fromEntries(Object.keys(by).map(g => [g, FW.fpwGone(vor[g], aft[g])]));
      st = { v: 2, tag, at: Date.now(), nb, by, vor, aft, weg0, seen: st?.tag === tag ? st.seen || {} : {} };
    }
  }
  // Ab dem Wechsel (Q-1): Echtzeit-Linien merken, Nachher aus dem aktuellen Fahrplan neu, Korrekturen gegen die erste Fassung
  if (st?.tag && st.vor && today >= st.tag) {
    const changed = new Map();
    for (const g of Object.keys(st.by)) {
      const sn = new Set([...(st.seen?.[g] || []), ...(seen.get(g) || [])]); (st.seen ||= {})[g] = [...sn];
      const r = FW.fpwRefresh(st.by[g], st.vor[g], st.aft?.[g] || null, einC?.get(g), day0, skip, sn, st.teil?.[g] ?? null); if (!r) continue;
      const gp = gaps.get(g); if (gp && r.gesamt[1] < FW.FPW.gapDrop * r.gesamt[0]) { r.luecke = gp.anteil; r.lueckeArt = gp.art; } else { delete r.luecke; delete r.lueckeArt; } // V-1: Datenlücke und Fahrplan stark geschrumpft
      const aftN = r.aft; delete r.aft; const gone = new Set(FW.fpwGone(st.vor[g], aftN)), ges = new Set(r.gesehen || []);
      const korr = (st.weg0?.[g] || []).filter((/** @type {string} */ k) => !gone.has(k)).map((/** @type {string} */ k) => [k, ges.has(k) ? 'echtzeit' : 'fahrplan']); delete r.gesehen;
      if (korr.length) r.korrigiert = korr; else delete r.korrigiert;
      const was = JSON.stringify([st.by[g].rows, st.by[g].gesamt, st.by[g].korrigiert || null, st.by[g].luecke != null]);
      st.by[g] = { ...r, halte: st.by[g].halte }; st.aft[g] = aftN;
      if (JSON.stringify([r.rows, r.gesamt, r.korrigiert || null, r.luecke != null]) !== was) changed.set(g, r.luecke != null ? new Set() : FW.fpwCutKeys(r, einC?.get(g)?.keys() || []));
    }
    if (changed.size) try { const hs = stops ? stops(new Map([...changed].filter(([, k]) => k.size))) : new Map(); for (const [g, k] of changed) if (stops || !k.size) st.by[g].halte = hs.get(g) || []; } catch (e) { ctx.log(`ÖPNV-Fahrplanwechsel (Halte): ${/** @type {any} */ (e).message}`); }
    if (changed.size) ctx.log(`ÖPNV-Fahrplanwechsel: ${changed.size} Gemeinden mit neuerem Fahrplan oder Echtzeit nachgerechnet, ${Object.values(st.by).filter((/** @type {any} */ d) => d.korrigiert).length} mit Korrekturen, ${Object.values(st.by).filter((/** @type {any} */ d) => d.luecke != null).length} mit Fahrplanlücke`);
  }
  if (st?.tag && file) await writeFile(file, gzipSync(JSON.stringify(st)));
  const until = st?.tag ? new Date(Date.parse(`${st.tag}T12:00:00Z`) + FW.FPW.keepDays * 864e5).toISOString().slice(0, 10) : null;
  if (!st?.tag || today > until) return () => null;
  let shar = new Map(); try { shar = FW.fpwSharing(JSON.parse(await readFile(path.join(ctx.DATA, 'events', 'daily-summary.json'), 'utf8')), st.tag, { today }); } catch { /* erster Lauf */ }
  ctx.log(`ÖPNV-Fahrplanwechsel ${st.tag}: ${Object.keys(st.by).length} Gemeinden verglichen (Stand ${new Date(st.at).toISOString().slice(0, 16)}), Wirkung auf Sharing ${shar.size ? `für ${shar.size} Gemeinden` : 'ab 7 Tagen danach'}`);
  const of = (/** @type {string} */ ags) => (st.by[ags] ? { ...st.by[ags], sharing: shar.get(ags) || null } : null); of.all = st.by;
  return of;
}
