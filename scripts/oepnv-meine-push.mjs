// Versand der Meldungen zu „Meine Verbindungen“ (N-12, 24.12.2026) an ntfy. Aufgerufen vom Sammler (Phase meine) und vom ÖPNV-live-Lauf.
// Das Secret NTFY_MEINE (Thema und Strecken) verlässt den Lauf nicht: im Protokoll stehen nur Zahlen, im Zustand nur Kennungen.
// Doppelte: eigener Zustand im Lauf, dazu die letzten Meldungen des Themas (ntfy hält sie 12 Stunden).
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import * as PU from '../lib/pulse-oepnv-push.js';

const BASE = 'https://ntfy.sh/', SITE = 'https://fcou1005.github.io/mobility-pulse/';

/**
 * @param {{ liveDir: string, secret?: string, now?: number, base?: string, stateFile?: string|null, log?: (s: string) => void }} o
 * @returns {Promise<number>} gesendete Meldungen
 */
export async function pushMeine({ liveDir, secret = process.env.NTFY_MEINE, now = Date.now(), base = BASE, stateFile = null, log = () => {} }) {
  const P = PU.parseSecret(secret);
  if (!P) { if (secret) log('Meine Verbindungen: Secret unbrauchbar (Wert von der Seite neu kopieren)'); return 0; }
  const live = new Map();
  for (const ags of new Set(P.list.map(e => e.ags))) { try { live.set(ags, JSON.parse(await readFile(path.join(liveDir, `${ags}.json`), 'utf8'))); } catch { /* keine Live-Datei für diesen Ort */ } }
  const due = PU.alerts(P.list, (ags) => live.get(ags) || null, now);
  if (!due.length) return 0;
  let sent = {}; try { sent = stateFile ? JSON.parse(await readFile(stateFile, 'utf8')) : {}; } catch { sent = {}; }
  let cached = '';
  try { const r = await fetch(`${base}${P.topic}/json?poll=1&since=12h`, { signal: AbortSignal.timeout(20e3) }); if (r.ok) cached = await r.text(); } catch { cached = ''; }
  let n = 0;
  for (const a of due) {
    if (sent[a.id] || cached.includes(`"${a.id}"`)) continue;
    try {
      // Kopfzeilen nur Latin-1 (ntfy); der Text ist UTF-8
      const r = await fetch(`${base}${P.topic}`, { method: 'POST', body: a.body, signal: AbortSignal.timeout(20e3),
        headers: { title: a.title.replace(/[^\x20-\xff]/g, ''), tags: `${a.kind === 'ausfall' ? 'no_entry' : 'hourglass_flowing_sand'},${a.id}`, priority: 'high', click: `${SITE}#oepnv` } });
      if (r.ok) { sent[a.id] = now; n++; } else log(`Meine Verbindungen: ntfy HTTP ${r.status}`);
      await r.body?.cancel().catch(() => {});
    } catch { log('Meine Verbindungen: ntfy nicht erreichbar'); }
  }
  if (stateFile) {
    for (const [id, at] of Object.entries(sent)) if (now - at > 2 * 86400e3) delete sent[id];
    await mkdir(path.dirname(stateFile), { recursive: true }); await writeFile(stateFile, JSON.stringify(sent));
  }
  log(`Meine Verbindungen: ${due.length} fällig, ${n} gesendet`);
  return n;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await pushMeine({ liveDir: process.argv[2] || 'out/oepnv/live', stateFile: process.argv[3] || null, log: (s) => console.log(`[meine] ${s}`) })
    .catch(() => { console.log('[meine] Fehler beim Versand'); });
}
