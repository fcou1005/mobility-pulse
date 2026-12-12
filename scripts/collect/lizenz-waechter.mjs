// Lizenz-Wächter (12.12.2026, T-1): Lizenzangabe je Quelle gegen den letzten Stand (Zustand im Tracker-Verzeichnis, nicht öffentlich nötig,
// aber ohne Kennungen von Fahrzeugen). Liefert Feed-Einträge und Push-Nachrichten; das Protokoll der letzten 60 Tage geht als ctx.licenceLog
// an DATA-LICENSE.md (Phase abschluss).
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as LZ from '../../lib/pulse-lizenz.js';

/** @param {any} ctx @param {{ name: (ags: string) => string }} o */
export async function licenceRun(ctx, { name }) {
  const file = ctx.TRACK_DIR ? path.join(ctx.TRACK_DIR, 'lizenz-stand.json') : null;
  let prev = null; if (file) try { prev = JSON.parse(await readFile(file, 'utf8')); } catch { /* erster Lauf */ }
  const { state, changes } = LZ.licenceWatch(prev, ctx.latest?.sources || [], { now: ctx.now });
  if (file) await writeFile(file, JSON.stringify(state));
  ctx.licenceLog = state.log;
  if (changes.length) ctx.log(`Lizenz-Wächter: ${changes.length} Quellen mit geänderter Lizenz (${[...new Set(changes.map(c => c.operator))].join(', ')})`);
  else if (!prev) ctx.log(`Lizenz-Wächter: ${Object.keys(state.cur).length} Quellen gemerkt`);
  const pend = Object.keys(state.pend).length; if (pend) ctx.log(`Lizenz-Wächter: ${pend} Quellen mit neuer Angabe in Beobachtung (zählt nach ${LZ.LZW.stable} Läufen)`);
  return LZ.licenceAlarms(changes, { now: ctx.now, name });
}
