// Ladesäulenregister der Bundesnetzagentur (CC BY 4.0) für Strecken und Ausbau: rund 60 MB, erscheint etwa monatlich. Einmal in 7 Tagen nachsehen, ob es eine
// neue Fassung gibt (Link auf der Übersichtsseite trägt das Datum), und nur dann laden. Ablage: laden/register.json.gz (privat, für laden-stand.mjs).
import path from 'node:path';
import { csvRows } from '../../lib/pulse-irve.js';
import { communeFinder, registerSites } from '../../lib/pulse-register.js';
import { readGz, writeGz } from './laden-stand.mjs';
import { getText } from './quellen.mjs';

export const PAGE = 'https://www.bundesnetzagentur.de/DE/Fachthemen/ElektrizitaetundGas/E-Mobilitaet/start.html';
const LINK = /https:\/\/data\.bundesnetzagentur\.de\/[^"\s]*Ladesaeulenregister_BNetzA_(\d{4}-\d{2}-\d{2})\.csv/;
/** @param {{ dir: string, now: number, ua: string, gem: Record<string, any[]>, log: (s: string) => void }} o */
export async function registerDe({ dir, now, ua, gem, log }) {
  const f = path.join(dir, 'register.json.gz'), old = await readGz(f); if (old && now - (old.geprueft || 0) < 7 * 86400e3) return;
  try {
    const m = LINK.exec(await getText(process.env.REGISTER_PAGE || PAGE, { ua })); if (!m) throw new Error('kein Link auf die CSV-Datei');
    if (old?.stand === m[1] && old.v === 1) { await writeGz(f, { ...old, geprueft: now }); return; }
    const text = await getText(process.env.REGISTER_CSV || m[0], { ua, ms: 300000 }), a = text.search(/^Ladeeinrichtungs-ID;/m); if (a < 0) throw new Error('Kopfzeile fehlt');
    const r = registerSites(csvRows(text.slice(a), ';'), communeFinder(gem)); if (r.sites.length < 1000 && !process.env.REGISTER_CSV) throw new Error(`nur ${r.sites.length} Standorte`);
    await writeGz(f, { v: 1, stand: m[1], geprueft: now, quelle: 'Ladesäulenregister der Bundesnetzagentur, CC BY 4.0', ...r }); log(`Register ${m[1]}: ${r.sites.length} Standorte`);
  } catch (e) { log(`Register: ${/** @type {Error} */ (e).message}${old ? ` – Stand ${old.stand} bleibt` : ''}`); if (old) await writeGz(f, { ...old, geprueft: now - 6 * 86400e3 }); }
}
