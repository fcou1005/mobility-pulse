// Sammler, Phase „woche“ (24.12.2026): history/week.json für „Meine Stadt“ (7-Tage-Kurven, „Seit gestern“) aus den Dateien dieses Laufs –
// daily.json (Phase „verfolgung“), die beiden letzten Verlaufstage und idle.json (Phase „ereignisse“). Rechnung: lib/pulse-week.js.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { weekDoc } from '../../lib/pulse-week.js';
import { withSchema } from '../../lib/pulse-schema.js';

export async function run(ctx) {
  const { DATA, now, log } = ctx;
  const read = async (...p) => { try { return JSON.parse(await readFile(path.join(DATA, ...p), 'utf8')); } catch { return null; } };
  const daily = await read('history', 'daily.json');
  if (!daily?.days?.length) return;
  const [today, yesterday] = [daily.days.at(-1), daily.days.at(-2)];
  try {
    const doc = weekDoc({ prev: await read('history', 'week.json'), daily, idle: await read('idle.json'), today: await read('history', `${today}.json`), yesterday: yesterday ? await read('history', `${yesterday}.json`) : null, now });
    await writeFile(path.join(DATA, 'history', 'week.json'), JSON.stringify(withSchema('history', doc)));
    log(`Wochenblick: ${Object.keys(doc.ags).length} Gemeinden, ${Object.values(doc.ags).filter(e => e.s).length} mit Vergleich zu gestern`);
  } catch (e) { log('Wochenblick:', e.message); }
}
