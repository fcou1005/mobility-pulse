// Sammler, Phase „meine“ (N-12, 24.12.2026): Push zu den gemerkten Verbindungen des Betreibers (Secret NTFY_MEINE) aus den Live-Dateien
// dieses Laufs. Ohne Secret passiert nichts. Der Zustand (nur Kennungen) liegt im privaten Zwischenspeicher.
import path from 'node:path';
import { pushMeine } from '../oepnv-meine-push.mjs';

export async function run(ctx) {
  const { DATA, TRACK_DIR, log } = ctx;
  if (!process.env.NTFY_MEINE) return;
  try { await pushMeine({ liveDir: path.join(DATA, 'oepnv', 'live'), stateFile: TRACK_DIR ? path.join(TRACK_DIR, 'meine-gesendet.json') : null, log }); }
  catch { log('Meine Verbindungen: Fehler beim Versand'); }
}
