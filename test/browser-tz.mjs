// Zeitzone des Geräts (17.12.2026, aus test/browser.mjs): Die Seite zeigt Zeiten in der Zeitzone des Gebiets. Wer sie von Tokio oder Los Angeles
// aus öffnet, muss denselben Text sehen wie in Berlin. Vorher rechneten Disposition („Berechnet 01:38 … Daten von 17:36“, „Flotte vom 14.11.“)
// und Quellen („Läufe heute“, Tagesmarken im Verlauf) mit der Uhr des Geräts; alle anderen Tests laufen fest in Europe/Berlin.
import { openFixturePage, settledText } from './browser-lib.mjs';

const VIEWS = ['live', 'stadt', 'ops', 'sources', 'oepnv', 'laden'];

/** @param {import('playwright').Browser} browser @param {number} port @param {{ at: number }} fx @param {(m: string) => void} fail */
export async function tzChecks(browser, port, fx, fail) {
  /** @type {Record<string, Record<string, string>>} */ const out = {};
  for (const tz of ['Europe/Berlin', 'Asia/Tokyo', 'America/Los_Angeles']) {
    const { page, errs, setCur, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 1440, height: 900 }, tz });
    out[tz] = {};
    for (const v of VIEWS) {
      setCur(v); await page.evaluate((x) => { location.hash = `#${x}`; }, v);
      await page.waitForSelector(`#view-${v}.active`, { timeout: 30000 }).catch(() => {});
      // Abstände zur echten Uhr („vor 3 Minuten“) hängen am Zeitpunkt des Laufs, nicht an der Zeitzone (21.12.2026: einmal 3, einmal 2 Minuten)
      out[tz][v] = (await settledText(page, v, v === 'ops' ? 20000 : 9000)).replace(/\b(vor|in) \d+ (Sekunden?|Minuten?|Stunden?|Std\.)/g, '$1 N $2');
    }
    await close();
    if (errs.length) fail(`Zeitzone ${tz}: Skriptfehler ${errs.slice(0, 3).join('; ')}`);
  }
  const bad = [];
  for (const tz of ['Asia/Tokyo', 'America/Los_Angeles']) for (const v of VIEWS) {
    const a = out['Europe/Berlin'][v].split(' '), b = out[tz][v].split(' ');
    if (a.join(' ') === b.join(' ')) continue;
    let k = 0; while (k < Math.min(a.length, b.length) && a[k] === b[k]) k++;
    bad.push(`${v} in ${tz}: „${a.slice(Math.max(0, k - 4), k + 3).join(' ')}“ wird „${b.slice(Math.max(0, k - 4), k + 3).join(' ')}“`);
  }
  if (bad.length) fail(`Zeitzone des Geräts ändert die Anzeige – ${bad.slice(0, 4).join(' | ')}`);
  else console.log(`✓ Zeitzone: ${VIEWS.length} Ansichten zeigen in Tokio und Los Angeles denselben Text wie in Berlin`);
}
