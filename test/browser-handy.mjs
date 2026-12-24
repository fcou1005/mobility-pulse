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
  { // N-12 (24.12.2026): „Push einrichten“ nur mit ?push=1; der Wert für das Secret enthält Thema und gemerkte Strecke
    const saved = JSON.stringify([{ ags: '08111000', station: 'Hauptbahnhof', linie: 'S1', art: 'sbahn', hhmm: '18:00' }]);
    const show = async (query) => {
      const o = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true, hash: 'oepnv', query });
      await o.page.evaluate((v) => localStorage.setItem('pt-meine', v), saved);
      await o.page.reload({ waitUntil: 'load' });
      await o.page.waitForSelector('#pt-meine .pt-mine li', { timeout: 30000 }).catch(() => {});
      return o;
    };
    const a = await show(''), plain = await a.page.locator('#pt-meine details.pt-push').count(); await a.close();
    const { page, errs, close } = await show('&push=1');
    await page.click('#pt-meine details.pt-push summary', { timeout: 15000 }).catch(() => {});
    await page.click('#pt-meine .pt-push li:first-child [data-pt-copy]', { timeout: 5000 }).catch(() => {});
    await page.waitForFunction(() => document.querySelector('.pt-push-said')?.textContent, null, { timeout: 5000 }).catch(() => {});
    const r = await page.evaluate(() => { const d = /** @type {any} */ (document.querySelector('#pt-meine details.pt-push'));
      return { open: !!d?.open, text: d?.innerText || '', value: d?.querySelector('[data-pt-copy]')?.dataset.ptCopy || '', said: d?.querySelector('.pt-push-said')?.textContent || '', topic: localStorage.getItem('pt-push-thema') }; });
    let j = null; try { j = JSON.parse(r.value); } catch { j = null; }
    if (plain !== 0 || !r.open || !/NTFY_MEINE/.test(r.text) || !r.topic || j?.thema !== r.topic || j?.v?.[0]?.[1] !== 'Hauptbahnhof' || !/Kopiert|selbst kopieren/.test(r.said) || errs.length) fail(`N-12: Push einrichten ${JSON.stringify({ plain, open: r.open, said: r.said, j, errs })}`);
    else console.log('✓ N-12: „Push einrichten“ nur mit ?push=1, Wert enthält Thema und Strecke');
    await close();
  }
  { // C5/C7 (24.12.2026): kleine Verlaufskurven an den Kennzahlen und die Zeile „Seit gestern“ in Meine Stadt (history/week.json)
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true, hash: 'stadt' });
    await page.waitForSelector('#view-stadt .sd-since', { timeout: 30000 }).catch(() => {});
    const r = await page.evaluate(() => ({ since: document.querySelector('#view-stadt .sd-since')?.textContent || '', sparks: [...document.querySelectorAll('#view-stadt .ans-kpi .sd-spark')].map(e => e.getAttribute('aria-label') || ''),
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
    if (!/^Seit gestern: /.test(r.since) || !/97 E-Scooter weniger als gestern um diese Zeit/.test(r.since) || r.sparks.length < 2 || !/Verlauf der letzten 3 Tage/.test(r.sparks[0]) || r.wide > 1 || errs.length) fail(`C5/C7: ${JSON.stringify(r)} ${errs.join('; ')}`);
    else console.log(`✓ C5/C7: ${r.sparks.length} Verlaufskurven und „${r.since}“`);
    await close();
  }
  { // D1 (24.12.2026): jede Karte hat einen Vollbild-Knopf; am Handy füllt die Karte den ganzen Bildschirm, Escape oder der Knopf führt zurück
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true });
    await page.waitForSelector('#map .mp-full a', { timeout: 30000 }).catch(() => {});
    const state = () => page.evaluate(() => { const b = document.getElementById('map'), r = b.getBoundingClientRect(), at = document.elementFromPoint(195, innerHeight - 12);
      return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), covers: !!at && b.contains(at), drag: b.classList.contains('leaflet-touch-drag'), pressed: b.querySelector('.mp-full a')?.getAttribute('aria-pressed'), label: b.querySelector('.mp-full a')?.getAttribute('aria-label') || '' }; });
    const before = await state();
    if (before.pressed === 'false') { await page.locator('#map .mp-full a').dispatchEvent('click'); await page.waitForTimeout(400); }
    const big = await state();
    await page.keyboard.press('Escape'); await page.waitForTimeout(400);
    const after = await state();
    if (before.pressed !== 'false' || big.pressed !== 'true' || big.w !== 390 || big.h !== 844 || big.top !== 0 || !big.covers || before.drag || !big.drag || after.drag || after.h !== before.h || after.pressed !== 'false' || !/Vollbild/.test(before.label) || errs.length) fail(`D1: ${JSON.stringify({ before, big, after })} ${errs.join('; ')}`);
    else console.log(`✓ D1: Karte im Vollbild (${big.w}×${big.h}), dort mit einem Finger verschiebbar, mit Escape zurück`);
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
