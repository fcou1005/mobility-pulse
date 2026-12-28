// AL (16.12.2026) Große Schrift und Tastatur am Handy (aus test/browser.mjs). Safari vergrößert über „aA“ die ganze Seite: bei 150 % ist die
// CSS-Breite eines 390-px-iPhones 260 px, bei 200 % 195 px. Ist die Seite dann breiter als der Bildschirm, zoomt Safari heraus und die
// Schrift wird wieder klein – also darf keine Ansicht breiter werden. Dazu: Zahlenfelder zeigen das Ziffernfeld (inputmode), Suchfelder die
// Taste „Suchen“ ohne Großschreibung und Autokorrektur (web/app-tidy.js keyboards).
import { openFixturePage } from './browser-lib.mjs';

const WIDE = ['live', 'stadt', 'oepnv', 'laden', 'signals', 'ops', 'spots', 'zonen', 'prognose-spots', 'vergleich', 'laender', 'bericht', 'auflagen', 'sources', 'usage', 'staedte', 'prognose-basis'];
const NARROW = ['live', 'stadt', 'ops', 'zonen', 'bericht', 'auflagen', 'sources', 'usage', 'prognose-basis'];

/** @param {import('playwright').Page} page @param {(v: string) => void} setCur @param {string} v */
async function open(page, setCur, v) {
  setCur(v); await page.evaluate((x) => { location.hash = `#${x}`; }, v);
  await page.waitForSelector(`#view-${v}.active`, { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(v === 'ops' ? 6000 : 3000);
}

/** @param {import('playwright').Browser} browser @param {number} port @param {{ at: number }} fx @param {(m: string) => void} fail */
export async function bigTextChecks(browser, port, fx, fail) {
  for (const [w, views] of /** @type {Array<[number, string[]]>} */ ([[260, WIDE], [195, NARROW]])) {
    const { page, errs, setCur, close } = await openFixturePage(browser, { port, fx, scope: '08111000', viewport: { width: w, height: Math.round(w * 1.7) }, touch: true });
    const wide = [], keys = [];
    for (const v of views) {
      await open(page, setCur, v);
      const r = await page.evaluate(([x, W]) => {
        const dw = document.documentElement.scrollWidth;
        // breitester Übeltäter: sichtbares Element im Inhalt, dessen rechte Kante über den Bildschirm ragt (nur zur Fehlermeldung)
        let who = '';
        if (dw > W) for (const e of document.querySelectorAll(`#view-${x} *`)) { const b = e.getBoundingClientRect(); if (b.right > W + 1 && b.width && b.width <= dw) { who = `${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${e.classList.length ? `.${[...e.classList].slice(0, 2).join('.')}` : ''}`; } }
        const miss = [...document.querySelectorAll(`#view-${x} input[type=number]:not([inputmode])`)].filter(i => !(Number(i.getAttribute('min')) < 0)).map(i => i.id || i.getAttribute('aria-label') || 'Zahl');
        for (const i of document.querySelectorAll(`#view-${x} input[type=search]`)) {
          const bad = [['enterkeyhint', 'search'], ['autocapitalize', 'off'], ['autocorrect', 'off'], ['spellcheck', 'false']].filter(([k, val]) => i.getAttribute(k) !== val).map(([k]) => k);
          if (bad.length) miss.push(`${i.id || 'Suche'} ohne ${bad.join('/')}`);
        }
        // ragt etwas über den rechten Rand, ohne die Seite zu verbreitern (abgeschnitten)? Tabellen, Karten und Leisten scrollen absichtlich;
        // Inhalt zugeklappter Abschnitte (.panel.shut, AD-1) ist unsichtbar und wird erst beim Öffnen gezeigt
        const cut = [...document.querySelectorAll(`#view-${x} *`)].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.right > W + 1 && !e.closest('.tbl, .leaflet-container, .seg, .toc, pre, [data-scrollx], .rp-weekwrap') && !e.closest('.panel.shut > :not(.panel-head)'); });
        if (cut.length && !who) { const e = cut.find(c => !cut.includes(/** @type {Element} */ (c.parentElement))) || cut[0]; who = `abgeschnitten: ${e.tagName.toLowerCase()}${e.className && typeof e.className === 'string' ? `.${e.className.split(' ')[0]}` : ''} „${(e.textContent || '').trim().slice(0, 30)}“`; }
        return { dw: cut.length ? Math.max(dw, W + 1) : dw, who, miss };
      }, /** @type {[string, number]} */ ([v, w]));
      if (r.dw > w) wide.push(`${v} ${r.dw} px (${r.who})`);
      if (w === 260 && r.miss.length) keys.push(`${v}: ${r.miss.slice(0, 4).join(', ')}`);
    }
    await close();
    if (wide.length) fail(`Große Schrift ${w} px: breiter als der Bildschirm – ${wide.join('; ')}`);
    else console.log(`✓ Große Schrift ${w} px (${w === 260 ? '150' : '200'} %): ${views.length} Ansichten passen in die Breite`);
    if (w === 260) {
      if (keys.length) fail(`Tastatur: ${keys.join(' | ')}`);
      else console.log('✓ Tastatur: Zahlenfelder mit Ziffernfeld, Suchfelder mit Taste „Suchen“, ohne Großschreibung und Autokorrektur');
    }
    if (errs.length) fail(`Große Schrift ${w} px: Skriptfehler ${errs.slice(0, 3).join('; ')}`);
  }
}
