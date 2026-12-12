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
 * @param {any} ctx @param {{ einC: Map<string, Map<string, number[]>>|null, day0: string|null, skip: Set<number>, today: string, sfx: string, stops?: (want: Map<string, Set<string>>) => Map<string, any[][]> }} o
 */
export async function fpwRun(ctx, { einC, day0, skip, today, sfx, stops }) {
  const file = ctx.TRACK_DIR ? path.join(ctx.TRACK_DIR, `oepnv-fpw${sfx}.json.gz`) : null; let st = null;
  try { st = file && existsSync(file) ? JSON.parse(gunzipSync(await readFile(file)).toString('utf8')) : null; } catch { st = null; }
  if (einC && day0) {
    const by = {}; let tag = null; for (const [g, lines] of einC) { const d = FW.fpwDoc(lines, day0, skip); if (d) { by[g] = d; tag = d.tag; } }
    if (stops && tag) try { const want = new Map(); for (const [g, d] of Object.entries(by)) { const k = FW.fpwCutKeys(d, einC.get(g)?.keys() || []); if (k.size) want.set(g, k); } for (const [g, h] of stops(want)) by[g].halte = h; } catch (e) { ctx.log(`ÖPNV-Fahrplanwechsel (Halte): ${/** @type {any} */ (e).message}`); }
    // derselbe Wechsel: nur ersetzen, wenn mindestens so viele Werktage vorher im Fenster sind (der Fahrplan rückt täglich vor, vorher wird kürzer)
    const nb = Math.max(0, ...Object.values(by).map((/** @type {any} */ d) => d.vorher.length));
    if (tag && (!st || st.tag < tag || (st.tag === tag && nb >= (st.nb ?? 0)))) { st = { v: 1, tag, at: Date.now(), nb, by }; if (file) await writeFile(file, gzipSync(JSON.stringify(st))); }
  }
  const until = st?.tag ? new Date(Date.parse(`${st.tag}T12:00:00Z`) + FW.FPW.keepDays * 864e5).toISOString().slice(0, 10) : null;
  if (!st?.tag || today > until) return () => null;
  let shar = new Map(); try { shar = FW.fpwSharing(JSON.parse(await readFile(path.join(ctx.DATA, 'events', 'daily-summary.json'), 'utf8')), st.tag); } catch { /* erster Lauf */ }
  ctx.log(`ÖPNV-Fahrplanwechsel ${st.tag}: ${Object.keys(st.by).length} Gemeinden verglichen (Stand ${new Date(st.at).toISOString().slice(0, 16)}), Wirkung auf Sharing ${shar.size ? `für ${shar.size} Gemeinden` : 'ab 7 Tagen danach'}`);
  const of = (/** @type {string} */ ags) => (st.by[ags] ? { ...st.by[ags], sharing: shar.get(ags) || null } : null); of.all = st.by;
  return of;
}
