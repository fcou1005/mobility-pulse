// AG (15.12.2026) Verbindung im Browser (aus test/browser.mjs): Offline nach dem Laden (Knopf „Offline“, Hinweis mit Stand, Ansicht lädt
// beim Wiederverbinden von selbst), Datenstand nicht erreichbar (nächster Versuch, Knopf „Jetzt erneut versuchen“, Gebiet aus dem Link bleibt)
// und Öffnen ohne Netz über den Service Worker der Startseite (web/sw.js, in Tests nur mit ?sw=1).
import { openFixturePage } from './browser-lib.mjs';

const ans = (page, v) => page.waitForSelector(`#view-${v} .view-answer .ans-s`, { timeout: 30000 }).then(() => true, () => false);
const notes = (page) => page.evaluate(() => [...document.querySelectorAll('#notice .note')].map(e => /** @type {HTMLElement} */ (e).innerText.replace(/\s+/g, ' ').trim()));
const btn = (page) => page.evaluate(() => { const b = /** @type {HTMLButtonElement|null} */ (document.getElementById('btn-live')); return b ? { text: b.textContent, disabled: b.disabled } : null; });

/** @param {import('playwright').Browser} browser @param {number} port @param {{ at: number }} fx @param {(m: string) => void} fail */
export async function netChecks(browser, port, fx, fail) {
  const ok = (m) => console.log(`✓ ${m}`);
  const base = { port, fx, scope: '08111000', viewport: { width: 390, height: 844 }, touch: true };
  // 1. Offline nach dem Laden, eine noch nie geöffnete Ansicht, wieder online
  {
    const o = await openFixturePage(browser, { ...base, hash: 'live' });
    await ans(o.page, 'live');
    await o.context.setOffline(true); await o.page.waitForTimeout(300);
    const b1 = await btn(o.page), n1 = await notes(o.page);
    await o.page.evaluate(() => { location.hash = '#oepnv'; }); await o.page.waitForTimeout(2500);
    const n2 = await notes(o.page);
    await o.context.setOffline(false); await o.page.waitForTimeout(300);
    const n3 = await notes(o.page), back = await ans(o.page, 'oepnv'), n4 = await notes(o.page), b2 = await btn(o.page);
    await o.close();
    const off = n1.find(x => /^Offline: Angezeigt wird der Stand von \d\d:\d\d\. /.test(x)), view = n2.find(x => /Ohne Verbindung lässt sich „ÖPNV“ nicht öffnen/.test(x));
    if (b1?.text !== 'Offline' || !b1.disabled || !off) fail(`Offline nach dem Laden: Knopf ${JSON.stringify(b1)}, Hinweise ${JSON.stringify(n1)}`);
    else ok(`Offline nach dem Laden: Knopf „Offline“ gesperrt, Hinweis „${off.slice(0, 48)} …“`);
    if (!view) fail(`Offline: Hinweis zur nicht geladenen Ansicht fehlt (${JSON.stringify(n2)})`); else ok(`Offline: „${view.slice(0, 50)} …“`);
    if (!n3.includes('Wieder verbunden.') || !back || n4.some(x => /Ohne Verbindung|Offline:/.test(x)) || b2?.text !== '↻ Live abrufen' || b2.disabled) fail(`Wieder online: Hinweise ${JSON.stringify(n3)} → ${JSON.stringify(n4)}, ÖPNV geladen ${back}, Knopf ${JSON.stringify(b2)}`);
    else ok('Wieder online: „Wieder verbunden.“, ÖPNV lädt von selbst, „Live abrufen“ wieder aktiv');
  }
  // 2. Datenstand beim Start nicht erreichbar (einmal 503): Hinweis mit nächstem Versuch, Knopf, danach Stuttgart wie im Link
  {
    let n = 0;
    const o = await openFixturePage(browser, { ...base, hash: 'live' });
    await o.page.route((u) => /^\/d\/latest(-core)?\.json$/.test(u.pathname), (r) => (n++ < 1 ? r.fulfill({ status: 503, body: '' }) : r.continue()));
    await o.page.reload(); await o.page.waitForSelector('[data-act="net-retry"]', { timeout: 20000 }).catch(() => null);
    const n1 = await notes(o.page);
    await o.page.click('[data-act="net-retry"]').catch(() => null);
    await o.page.waitForFunction(() => /Fahrzeuge in Stuttgart/.test(document.querySelector('#view-live .view-answer .ans-s')?.textContent || ''), null, { timeout: 20000 }).catch(() => null);
    const a = await o.page.locator('#view-live .view-answer .ans-s').innerText().catch(() => ''), q = await o.page.evaluate(() => location.search), n2 = await notes(o.page);
    await o.close();
    const msg = n1.find(x => /nicht erreichbar \(503\)\. Nächster Versuch von selbst um \d\d:\d\d:\d\d\. Jetzt erneut versuchen/.test(x));
    if (!msg) fail(`Datenstand 503: Hinweis ${JSON.stringify(n1)}`); else ok(`Datenstand nicht erreichbar: „${msg.slice(0, 80)} …“`);
    if (!/Fahrzeuge in Stuttgart/.test(a) || !/scope=08111000/.test(q) || n2.some(x => /nicht erreichbar/.test(x))) fail(`Datenstand 503, nach „Jetzt erneut versuchen“: „${a}“, ${q}, ${JSON.stringify(n2)}`);
    else ok('Datenstand nach „Jetzt erneut versuchen“ geladen, Gebiet aus dem Link bleibt (Stuttgart)');
  }
  // 3. Öffnen ohne Netz: Service Worker hält Seite und Datenstand
  {
    const o = await openFixturePage(browser, { ...base, hash: 'live', query: '&sw=1' });
    await ans(o.page, 'live');
    const ctl = await o.page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 }).then(() => true, () => false);
    await o.page.reload(); await ans(o.page, 'live'); await o.page.waitForTimeout(1500); // jetzt laufen alle Dateien über den Service Worker
    await o.context.setOffline(true);
    await o.page.reload().catch(() => null);
    const got = await ans(o.page, 'live'), a = got ? await o.page.locator('#view-live .view-answer .ans-s').innerText() : '', n1 = await notes(o.page), b1 = await btn(o.page);
    await o.context.setOffline(false); await o.close();
    if (!ctl || !/Fahrzeuge in Stuttgart/.test(a) || !n1.some(x => /^Offline: Angezeigt wird der Stand von/.test(x)) || b1?.text !== 'Offline') fail(`Öffnen ohne Netz: Service Worker ${ctl}, Antwort „${a}“, Hinweise ${JSON.stringify(n1)}, Knopf ${JSON.stringify(b1)}`);
    else ok(`Öffnen ohne Netz (Service Worker): „${a.slice(0, 50)} …“ mit Hinweis „Offline“`);
  }
}
