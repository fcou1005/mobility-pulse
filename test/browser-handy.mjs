// Nachtrunden 2 und 3 (21.12.2026): Handy-Funktionen mit festem Datenstand – Lupe neben der Filterzeile öffnet die Suche (B1), Punkt an der
// Leiste bei kritischen Auffälligkeiten (B3), „Beim Öffnen: Wo ich zuletzt war“ (B10), Hinweis „Als App nutzen“ fürs iPhone erst nach dem
// Scrollen und nur einmal (A2), nachgeladene Ansichten Nutzung und Kalibrierung (V-1), Ladepunkte in Meine Stadt (22.12.).
import { readFile } from 'node:fs/promises';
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
    await ctx.route('**/*', (r) => (new URL(r.request().url()).hostname === '127.0.0.1' ? r.continue() : r.abort())); // wie openFixturePage: kein Netz
    const page = await ctx.newPage(), errs = /** @type {string[]} */ ([]); page.on('pageerror', e => { if (!(browser.browserType().name() === 'webkit' && /access control checks/.test(e.message))) errs.push(e.message); });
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
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true, hash: 'stadt',
      patch: { 'laden/lage.json': (j) => ({ ...j, schemaVersion: '1.1', treffer: { 1: { n: 240, mae: 0.04, naiv: 0.062 } } }) } });
    await page.waitForSelector('#sd-laden:not([hidden]) .ld-list li', { timeout: 30000 }).catch(() => {});
    const r = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#sd-laden .ld-list li .ld-k')].map(e => e.textContent), prog: document.querySelectorAll('#sd-laden .ld-prog span').length,
      txt: document.querySelector('#sd-laden .ld-list li')?.textContent || '', src: document.querySelector('#sd-laden p:last-child')?.textContent || '', note: document.querySelector('#sd-laden')?.textContent || '' }));
    if (r.rows.length !== 3 || !/Schnellladen/.test(r.rows[0]) || r.prog < 6 || !/7 von 118 belegt/.test(r.txt) || !/EnBW AG/.test(r.src) || !/im Mittel 4 Prozentpunkte daneben \(„wie jetzt“: 6\)/.test(r.note) || errs.length) fail(`Laden: Kasten in Meine Stadt ${JSON.stringify(r)} ${errs.join('; ')}`);
    else console.log(`✓ Laden: Ladepunkte jetzt in Meine Stadt (${r.rows.length} Klassen, Prognose ${r.prog} Stunden)`);
    await close();
  }
  { // Ansicht Laden (28.12.2026): Standorte, Filter, Prognose ohne eigenes Profil (Tübingen aus dem deutschen Verlauf), Ortswahl, Deutschland, Karten-Fenster
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true, hash: 'laden',
      patch: { 'laden/lage.json': (j) => ({ ...j, schemaVersion: '1.2', prog: { ...j.prog, DE: { ac: Array(24).fill(0.1), hpc: Array.from({ length: 24 }, (_, i) => 0.05 + i / 100) } }, betreiber: [['EnBW', 10, 40, 4, 1, 0, 20]] }), 'laden/orte/08.json': (j) => ({ ...j, fertig: false }) } });
    const look = () => page.evaluate(() => ({ ans: document.querySelector('#ans-laden')?.textContent || '', sites: document.querySelectorAll('#lad-sites tbody tr').length, fc: document.querySelectorAll('.lad-chart path').length, ops: document.querySelectorAll('#lad-more table').length, rank: document.querySelectorAll('#lad-rank tbody tr').length, part: !!document.querySelector('#lad-part') }));
    const wait = (/** @type {string} */ n) => page.waitForFunction((x) => document.querySelector('#ans-laden')?.textContent?.includes(x) && document.querySelector('#lad-more')?.children.length, n, { timeout: 30000 }).catch(() => {});
    await wait('In Stuttgart'); const a = await look();
    await page.waitForTimeout(1500); await page.focus('.lad-map'); await page.keyboard.press('n'); // Tastatur der Karte (web/mapkeys.js) kommt nachgeladen
    const pop = await page.waitForSelector('.leaflet-popup-content', { timeout: 10000 }).then(h => h.textContent()).then(x => x || '').catch(() => '');
    await page.evaluate(() => { /** @type {HTMLElement} */ (document.querySelector('.lad-tog [data-c="hpc"]')).click(); }); const hpc = await page.evaluate(() => [...document.querySelectorAll('#lad-sites tbody tr')].every(x => /HPC/.test(x.textContent || '')));
    const go = (/** @type {string} */ v) => page.evaluate((x) => { const q = /** @type {HTMLInputElement} */ (document.querySelector('#lad-q')); q.value = x; q.dispatchEvent(new Event('change')); }, v);
    await go('Nirgendwo'); const miss = await page.textContent('#lad-miss'); await go('Tübingen'); await wait('In Tübingen'); const b = await look();
    await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelector('#lad-de')).click()); await wait('In Deutschland'); const d = await look();
    const part = await page.evaluate(() => !!document.querySelector('#lad-part')); // Deutschland: Stamm im Fixture vollständig, kein Hinweis
    if (part || !a.part || !/2\.227 von 2\.692/.test(a.ans) || a.sites < 10 || !a.fc || a.ops < 2 || !/Route/.test(pop) || !hpc || !/finde ich nicht/.test(miss || '') || b.fc < 2 || !b.sites || !d.rank || errs.length) fail(`Ansicht Laden: ${JSON.stringify({ a, pop: pop.slice(0, 80), hpc, miss, b, d })} ${errs.join('; ')}`);
    else console.log(`✓ Ansicht Laden: ${a.sites} Standorte, Filter, Karten-Fenster, Ortswahl Tübingen mit Prognose aus dem deutschen Verlauf, Deutschland mit ${d.rank} Städten`);
    await close();
  }
  { // Laden: Fahrt mit Ladestopps, Strecken, Ausbau (28.12.2026, LD-2); Routendienst nachgestellt mit der Strecke aus dem Fixture
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true, hash: 'laden',
      patch: { 'laden/lage.json': (j) => ({ ...j, prog: { ...j.prog, DE: { hpc: Array(24).fill(0.3) } } }), 'laden/gemeinden.json': (j) => ({ ...j, g: { ...j.g, '09162000': ['München', 48.14, 11.58] } }) } });
    const R = JSON.parse(await readFile(new URL('./fixtures/web-data/laden/strecken.json', import.meta.url), 'utf8')).r.find((/** @type {any} */ r) => r.id === 'stuttgart-muenchen'), co = []; for (let i = 0; i < R.linie.length; i += 2) co.push([R.linie[i + 1], R.linie[i]]);
    await page.route('https://router.project-osrm.org/**', r => r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*' }, json: { routes: [{ distance: R.km * 1000, duration: R.min * 60, geometry: { coordinates: co } }] } }));
    await page.click('[data-tab="strecke"]', { timeout: 30000 }).catch(() => {}); await page.waitForSelector('#lad-trip', { timeout: 30000 }).catch(() => {});
    await page.fill('#lad-a', 'Stuttgart'); await page.fill('#lad-b', 'München'); await page.fill('#lad-r', '180'); await page.click('#lad-trip button[type="submit"]');
    await page.waitForSelector('.lad-stops li', { timeout: 15000 }).catch(() => {});
    const trip = await page.evaluate(() => ({ n: document.querySelectorAll('.lad-stops li').length, pins: document.querySelectorAll('.lad-stop').length, txt: document.querySelector('#lad-trip-out')?.textContent || '', lines: document.querySelectorAll('#lad-lines tbody tr').length, wide: document.documentElement.scrollWidth - innerWidth }));
    await page.click('[data-tab="ausbau"]'); await page.waitForSelector('#lad-need tbody tr', { timeout: 15000 }).catch(() => {});
    const need = await page.evaluate(() => ({ rows: document.querySelectorAll('#lad-need tbody tr').length, own: /Was in Stuttgart fehlt/.test(document.querySelector('#lad-part2')?.textContent || ''), grow: document.querySelectorAll('#lad-grow rect').length, wide: document.documentElement.scrollWidth - innerWidth }));
    if (!trip.n || trip.pins !== trip.n || !/219 km/.test(trip.txt) || !/voraussichtlich \d+ % belegt/.test(trip.txt) || trip.lines !== 3 || trip.wide > 0 || need.rows !== 15 || !need.own || need.grow !== 24 || need.wide > 0 || errs.length) fail(`Laden planen: ${JSON.stringify({ trip, need })} ${errs.join('; ')}`);
    else console.log(`✓ Laden planen: ${trip.n} Ladestopp(s) Stuttgart – München, ${trip.lines} Strecken, Ausbau mit ${need.rows} Gemeinden`);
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
  { // H2/H4 (24.12.2026): „Nächste 3 Stunden“ oben in der Prognose; an besonderen Tagen ein Hinweis in Klartext
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true, hash: 'prognose' });
    await page.waitForSelector('#view-prognose .ans-k', { timeout: 30000 }).catch(() => {});
    const read = () => page.evaluate(() => ({ next: [...document.querySelectorAll('#view-prognose .fv-next li')].map(e => e.textContent), day: [...document.querySelectorAll('#view-prognose .fv-special li')].map(e => e.textContent),
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
    const r = await read();
    if (r.next.length !== 3 || !r.next.every(x => /^\d{2}–\d{2} Uhr[\d.]+/.test(x)) || r.day.length || r.wide > 1) fail(`H2: nächste Stunden ${JSON.stringify(r)}`); else console.log(`✓ H2: „Nächste 3 Stunden“ (${r.next.join(', ')})`);
    await page.clock.setSystemTime(new Date('2026-12-24T09:00:00+01:00'));
    await page.reload({ waitUntil: 'load' }); await page.waitForSelector('#view-prognose .ans-k', { timeout: 30000 }).catch(() => {});
    await page.waitForSelector('#view-prognose .fv-special li', { timeout: 15000 }).catch(() => {});
    const x = await read();
    if (x.day.length !== 3 || !/Heute, Heiligabend/.test(x.day[0]) || !/Morgen, 1\. Weihnachtstag/.test(x.day[1]) || !/2\. Weihnachtstag/.test(x.day[2]) || x.wide > 1 || errs.length) fail(`H4: Feiertagshinweis ${JSON.stringify(x)} ${errs.join('; ')}`);
    else console.log(`✓ H4: ${x.day.length} Feiertagshinweise („${x.day[0].slice(0, 70)}…“)`);
    await close();
  }
  { // M1/G3/G5/G9 (24.12.2026): Disposition – Feiertagsmodell, Tour teilen, Kalender-Knopf, Warnung bei altem Stand
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true, hash: 'ops' });
    await page.addInitScript(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { /** @type {any} */ (window).__shared = d; } }); });
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#ops-shift-run', { timeout: 90000 }).catch(() => {});
    const fresh = await page.evaluate(() => document.querySelector('#ops-answer .ops-old')?.textContent || '');
    await page.click('#ops-shift-run'); await page.waitForSelector('#ops-shift-out [data-shift-ics]', { timeout: 20000 }).catch(() => {});
    const cal = await page.evaluate(() => document.querySelector('#ops-shift-out [data-shift-ics]')?.textContent || '');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }).catch(() => null), page.click('#ops-shift-out [data-shift-ics]').catch(() => {})]);
    await page.click('#ops-shift-out [data-shift-driver]:not([disabled])'); await page.waitForSelector('#ops-driver-qr svg', { timeout: 15000 }).catch(() => {});
    await page.click('#ops-driver-share').catch(() => {});
    const sh = await page.evaluate(() => ({ url: /** @type {any} */ (window).__shared?.url || '', title: /** @type {any} */ (window).__shared?.title || '', qr: Math.round(document.querySelector('#ops-driver-qr svg')?.getBoundingClientRect().width || 0) }));
    await page.click('#ops-driver-close');
    if (!/In den Kalender/.test(cal) || !/\.ics$/.test(dl?.suggestedFilename() || '') || !/fahrer\.html#t=/.test(sh.url) || !sh.title || sh.qr < 250) fail(`G3/G5: ${JSON.stringify({ cal, file: dl?.suggestedFilename(), ...sh, url: sh.url.slice(0, 60) })}`);
    else console.log(`✓ G3/G5: Tour teilen (QR ${sh.qr} px), „${cal}“ lädt ${dl.suggestedFilename()}`);
    await page.clock.setSystemTime(new Date(fx.at + 3 * 3600e3)); await page.locator('#ops-run').dispatchEvent('click');
    await page.waitForSelector('#ops-answer .ops-old', { timeout: 30000 }).catch(() => {});
    const old = await page.evaluate(() => document.querySelector('#ops-answer .ops-old')?.textContent || '');
    if (fresh || !/Stand .* ist 3 Stunden alt/.test(old)) fail(`G9: Warnung frisch „${fresh}“, nach 3 Stunden „${old}“`); else console.log(`✓ G9: „${old}“`);
    await page.clock.setSystemTime(new Date('2026-12-31T16:00:00+01:00')); await page.locator('#ops-run').dispatchEvent('click');
    await page.waitForSelector('#ops-answer .ops-day', { timeout: 30000 }).catch(() => {});
    const ny = await page.evaluate(() => document.querySelector('#ops-answer .ops-day')?.textContent || '');
    // die Antwort wird nach dem Plan noch einmal gezeichnet (Kennzahlen kommen nach): trifft der Tipp den alten Knopf, ein zweites Mal
    for (let i = 0; i < 3; i++) { await page.click('#ops-answer [data-night]', { timeout: 10000 }).catch(() => {}); if (await page.waitForFunction(() => /** @type {HTMLInputElement|null} */ (document.querySelector('#ops-shift-from'))?.value === '00:00', null, { timeout: 2000 }).then(() => true, () => false)) break; }
    const night = await page.evaluate(() => [/** @type {HTMLInputElement} */ (document.querySelector('#ops-shift-from'))?.value, /** @type {HTMLInputElement} */ (document.querySelector('#ops-shift-to'))?.value]);
    if (!/Silvester/.test(ny) || night.join() !== '00:00,04:00' || errs.length) fail(`M1: Silvester „${ny}“, Nachtschicht ${night} ${errs.join('; ')}`); else console.log(`✓ M1: „${ny.slice(0, 80)}…“, Nachtschicht 00:00–04:00`);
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

/** Runde 8 (24.12.2026): „Was ist neu“ (I4), Datensparen (K2), Begriffe antippen (J4), leere Zustände mit nächstem Schritt (B12) */
export async function handyChecks2(browser, port, fx, fail) {
  {
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true });
    await page.waitForSelector('#view-live .ans-k', { timeout: 30000 });
    await page.locator('#btn-news').dispatchEvent('click');
    await page.waitForSelector('#news-dlg[open] li', { timeout: 15000 }).catch(() => {});
    const r = await page.evaluate(() => ({ n: document.querySelectorAll('#news-dlg li').length, t: document.querySelector('#news-dlg h2')?.textContent || '', w: document.querySelector('#news-dlg')?.getBoundingClientRect().width || 0 }));
    await page.keyboard.press('Escape');
    if (r.n < 5 || !/Was ist neu/.test(r.t) || r.w > 390) fail(`I4: Was ist neu ${JSON.stringify(r)}`); else console.log(`✓ I4: „Was ist neu“ mit ${r.n} Punkten`);
    // K2: Datensparen merkt sich die Wahl und unterbindet den automatischen Live-Abruf
    await page.locator('#chk-save').dispatchEvent('click');
    const k = await page.evaluate(() => ({ on: localStorage.getItem('mp-save'), checked: /** @type {HTMLInputElement} */ (document.querySelector('#chk-save')).checked }));
    await page.goto(`http://127.0.0.1:${port}/?data=/d/&scope=08111000#live`, { waitUntil: 'load' }); await page.waitForSelector('#view-live .ans-k', { timeout: 30000 }); await page.waitForTimeout(1500);
    const live = await page.evaluate(() => ({ prog: !!document.querySelector('#live-prog'), note: document.querySelector('#mp-toast')?.textContent || '', checked: /** @type {HTMLInputElement} */ (document.querySelector('#chk-save')).checked }));
    if (k.on !== '1' || !k.checked || live.prog || !live.checked || !/Datensparen/.test(live.note) || errs.length) fail(`K2: ${JSON.stringify({ k, live })} ${errs.join('; ')}`); else console.log(`✓ K2: Datensparen – ${live.note}`);
    await close();
  }
  { // J4: Begriff in einem sortierbaren Spaltenkopf antippen
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true, hash: 'vergleich' });
    await page.waitForSelector('th abbr.gl-q', { timeout: 30000 }).catch(() => {});
    const n = await page.locator('th abbr.gl-q').count();
    if (n) await page.locator('th abbr.gl-q').first().dispatchEvent('click');
    const txt = await page.evaluate(() => document.querySelector('#gloss-pop')?.textContent || '');
    if (!n || txt.length < 20 || errs.length) fail(`J4: ${n} Fragezeichen, Erklärung „${txt}“ ${errs.join('; ')}`); else console.log(`✓ J4: ${n} Fragezeichen in sortierbaren Köpfen („${txt.slice(0, 50)}…“)`);
    await close();
  }
  { // E1 (24.12.2026): „Haltestelle in meiner Nähe“ – Standort freigeben, die Tafel der nächsten Station mit Gehzeit erscheint
    const { page, errs, close, context } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true, hash: 'oepnv' });
    await context.grantPermissions(['geolocation']); await context.setGeolocation({ latitude: 48.7835, longitude: 9.1815 });
    await page.waitForSelector('#pt-near', { timeout: 30000 }).catch(() => {});
    await page.locator('#pt-near').dispatchEvent('click');
    await page.waitForSelector('#pt-find-out .pt-board', { timeout: 15000 }).catch(() => {});
    const r = await page.evaluate(() => ({ near: document.querySelector('#pt-near-out')?.textContent || '', board: document.querySelector('#pt-find-out h3')?.textContent || '', wide: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
    if (!/Nächste Haltestelle: .+, \d+ Min\. zu Fuß \(\d+ m\)/.test(r.near) || !/Abfahrten/.test(r.board) || r.wide > 1 || errs.length) fail(`E1: ${JSON.stringify(r)} ${errs.join('; ')}`);
    else console.log(`✓ E1: ${r.near}`);
    await context.setGeolocation({ latitude: 53.55, longitude: 10.0 });
    await page.locator('#pt-near').dispatchEvent('click'); await page.waitForTimeout(600);
    const far = await page.evaluate(() => document.querySelector('#pt-near-out')?.textContent || '');
    if (!/Keine Haltestelle/.test(far)) fail(`E1: weit weg „${far}“`);
    await close();
  }
  { // M2 (24.12.2026): Länder am Handy – Name oben in der Zeile, Zeilen nicht turmhoch
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: 'DE', viewport: { width: 390, height: 844 }, touch: true, hash: 'laender' });
    await page.waitForSelector('#view-laender .wl-ov tbody tr', { timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1000);
    const r = await page.evaluate(() => [...document.querySelectorAll('#view-laender .wl-ov tbody tr')].map(tr => { const a = tr.querySelector('a.wl-land'), b = tr.getBoundingClientRect(); return { top: a ? Math.round(a.getBoundingClientRect().top - b.top) : -1, h: Math.round(b.height) }; }));
    if (!r.length || r.some(x => x.top < 0 || x.top > 24 || x.h > 200) || errs.length) fail(`M2: Länder am Handy ${JSON.stringify(r)} ${errs.join('; ')}`);
    else console.log(`✓ M2: Länder am Handy – Name oben, höchste Zeile ${Math.max(...r.map(x => x.h))} px`);
    await close();
  }
  { // B12: leerer Zustand mit nächstem Schritt (Signale ohne Treffer im Filter)
    const { page, errs, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true, hash: 'signals' });
    await page.waitForSelector('#sig-filter button', { timeout: 30000 }).catch(() => {});
    const zero = await page.evaluate(() => { const b = [...document.querySelectorAll('#sig-filter button')].find(x => x.querySelector('.mono')?.textContent === '0'); if (b) /** @type {HTMLElement} */ (b).click(); return !!b; });
    await page.waitForTimeout(400);
    const has = await page.evaluate(() => !!document.querySelector('#sig-cards [data-empty]'));
    if (has) await page.locator('#sig-cards [data-empty]').dispatchEvent('click');
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => ({ on: document.querySelector('#sig-filter button.on')?.getAttribute('data-cat'), cards: document.querySelectorAll('#sig-cards .card').length }));
    if (zero && (!has || after.on !== 'all' || !after.cards) || errs.length) fail(`B12: ${JSON.stringify({ zero, has, after })} ${errs.join('; ')}`); else console.log(zero ? `✓ B12: leerer Filter führt mit einem Tipp zurück (${after.cards} Signale)` : '✓ B12: kein leerer Filter im Fixture (nicht geprüft)');
    await close();
  }
}
