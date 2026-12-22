// Nachtrunden 2 und 3 (21.12.2026): Handy-Funktionen mit festem Datenstand – Lupe neben der Filterzeile öffnet die Suche (B1), Punkt an der
// Leiste bei kritischen Auffälligkeiten (B3), „Beim Öffnen: Wo ich zuletzt war“ (B10), Hinweis „Als App nutzen“ fürs iPhone erst nach dem
// Scrollen und nur einmal (A2), nachgeladene Ansichten Nutzung und Kalibrierung (V-1), Ladepunkte in Meine Stadt (22.12.).
import { createRequire } from 'node:module';
import { openFixturePage } from './browser-lib.mjs';
const require = createRequire(import.meta.url);

/** @param {import('playwright').Browser} browser @param {number} port @param {any} fx @param {(m: string) => void} fail */
export async function handyChecks(browser, port, fx, fail) {
  {
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true });
    await page.waitForSelector('#view-live .ans-k', { timeout: 30000 });
    const r = await page.evaluate(() => ({ jump: getComputedStyle(/** @type {Element} */ (document.querySelector('#btn-jump-m'))).display, dots: [...document.querySelectorAll('#nav .nav-dot')].map(d => `${/** @type {HTMLElement} */ (d).dataset.kind}:${d.textContent}`) }));
    await page.click('#btn-jump-m'); await page.waitForTimeout(400);
    const pal = await page.evaluate(() => { const p = /** @type {HTMLElement|null} */ (document.querySelector('#pal')); return !!p && !p.hidden && getComputedStyle(p).display !== 'none'; });
    if (r.jump === 'none' || !pal) fail(`B1: Lupe am Handy ${r.jump}, Suche ${pal ? 'offen' : 'nicht offen'}`); else console.log('✓ B1: Lupe neben der Filterzeile öffnet die Suche');
    if (!r.dots.some(d => /^heute:\d+ kritische/.test(d))) fail(`B3: kein Punkt an „Heute“ trotz kritischer Auffälligkeiten (${r.dots.join(', ') || 'keiner'})`); else console.log(`✓ B3: Punkt an der Leiste (${r.dots.join(', ')})`);
    // B10: „Wo ich zuletzt war“ – Disposition öffnen, ohne Ansicht im Link neu laden
    await page.evaluate(() => { localStorage.setItem('mp-rolle', 'zuletzt'); location.hash = '#prognose'; });
    await page.waitForSelector('#view-prognose.active', { timeout: 20000 }).catch(() => {});
    await page.goto(page.url().replace(/#.*$/, ''), { waitUntil: 'load' }); await page.waitForTimeout(1500);
    const start = await page.evaluate(() => document.querySelector('.view.active')?.id);
    if (start !== 'view-prognose') fail(`B10: Start „zuletzt“ öffnet ${start} statt view-prognose`); else console.log('✓ B10: „Wo ich zuletzt war“ öffnet die zuletzt gezeigte Ansicht');
    if (errs.length) fail(`Handy: Skriptfehler ${errs.slice(0, 3).join('; ')}`);
    await close();
  }
  { // A2 fürs iPhone (Safari fragt nicht selbst): erst nach dem Scrollen, „Nicht jetzt“ merkt sich das
    const { chromium, devices } = require('playwright'); void chromium;
    const ctx = await browser.newContext({ ...devices['iPhone 13'], locale: 'de-DE', timezoneId: 'Europe/Berlin' });
    await ctx.addInitScript(() => { try { if (!sessionStorage.getItem('t')) { sessionStorage.setItem('t', '1'); localStorage.setItem('mp-visits', '2'); localStorage.setItem('mp-first-done', '1'); } } catch { /* */ } });
    const page = await ctx.newPage(), errs = /** @type {string[]} */ ([]); page.on('pageerror', e => errs.push(e.message));
    await page.goto(`http://127.0.0.1:${port}/?data=/d/&scope=08111000&pwa=1#live`, { waitUntil: 'load' });
    await page.waitForSelector('#view-live .ans-k', { timeout: 30000 }); await page.waitForTimeout(800);
    const before = await page.evaluate(() => !!document.querySelector('#pwa-card'));
    await page.evaluate(() => scrollTo(0, 900)); await page.waitForTimeout(400);
    const text = await page.evaluate(() => document.querySelector('#pwa-card p')?.textContent || '');
    await page.click('#pwa-card [data-act="pwa-later"]').catch(() => {});
    await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#view-live .ans-k', { timeout: 30000 }); await page.evaluate(() => scrollTo(0, 900)); await page.waitForTimeout(600);
    const again = await page.evaluate(() => !!document.querySelector('#pwa-card'));
    if (before || !/Zum Home-Bildschirm/.test(text) || again || errs.length) fail(`A2: Hinweis vor dem Scrollen ${before}, Text „${text.slice(0, 60)}“, nach „Nicht jetzt“ erneut ${again}, Fehler ${errs.join('; ')}`);
    else console.log('✓ A2: „Als App nutzen“ fürs iPhone erst nach dem Scrollen, „Nicht jetzt“ hält');
    await ctx.close();
  }
  { // Ladepunkte in Meine Stadt (22.12.2026): Kasten mit drei Klassen, Prognose-Zeile für Stuttgart (laden/lage.json im Fixture)
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true, hash: 'stadt' });
    await page.waitForSelector('#sd-laden:not([hidden]) .ld-list li', { timeout: 30000 }).catch(() => {});
    const r = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#sd-laden .ld-list li .ld-k')].map(e => e.textContent), prog: document.querySelectorAll('#sd-laden .ld-prog span').length,
      txt: document.querySelector('#sd-laden .ld-list li')?.textContent || '', src: document.querySelector('#sd-laden p:last-child')?.textContent || '' }));
    if (r.rows.length !== 3 || !/Schnellladen/.test(r.rows[0]) || r.prog < 6 || !/7 von 118 belegt/.test(r.txt) || !/EnBW AG/.test(r.src) || errs.length) fail(`Laden: Kasten in Meine Stadt ${JSON.stringify(r)} ${errs.join('; ')}`);
    else console.log(`✓ Laden: Ladepunkte jetzt in Meine Stadt (${r.rows.length} Klassen, Prognose ${r.prog} Stunden)`);
    await close();
  }
  { // V-1: Nutzung und Kalibrierung werden nachgeladen und zeichnen
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 1440, height: 900 }, hash: 'usage' });
    await page.waitForSelector('#usage-answer .ans-s', { timeout: 30000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelectorAll('#tbl-usage tbody tr').length > 0 && !!document.querySelector('#chart-usage svg'), null, { timeout: 30000 }).catch(() => {});
    const r = await page.evaluate(() => ({ rows: document.querySelectorAll('#tbl-usage tbody tr').length, chart: !!document.querySelector('#chart-usage svg'), ans: document.querySelector('#usage-answer .ans-s')?.textContent || '' }));
    if (!r.rows || !r.chart || !/Fahrtbeginne/.test(r.ans) || errs.length) fail(`V-1: Nutzung nach dem Nachladen ${JSON.stringify(r)} ${errs.join('; ')}`); else console.log(`✓ V-1: Nutzung nachgeladen (${r.rows} Anbieter, Diagramm)`);
    await close();
  }
}
