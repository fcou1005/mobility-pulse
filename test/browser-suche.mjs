// Suche „Springen“ im Browser (aus test/browser.mjs; allein: node test/browser-suche.mjs). Anlass 27.12.2026: „Spots erkennen“ fand die
// vermuteten Deploy-Spots nicht. Geprüft: Frage aus einer anderen Ansicht führt hin (Rechner und Handy); jede sichtbare Überschrift steht im
// Verzeichnis (web/search-index.js); jeder Eintrag lässt sich anspringen (außer denen, die dieser Datenstand nicht zeigt); ohne Gemeinde
// sagt die Seite, was fehlt, und springt nach der Wahl.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { openFixturePage, settledText } from './browser-lib.mjs';
import { SECTIONS, ALT_KEYS, NEEDS, NOT_SECTIONS, TARGET, headingPattern, labelOf, norm } from '../web/search-index.js';

/** Einträge, deren Abschnitt der feste Datenstand in Stuttgart nicht zeigt (mit neueren Daten oder anderer Auswahl sichtbar): die Suche
 *  muss dann zum Ausweichziel springen oder sagen, worauf sie wartet */
export const NOT_IN_FIXTURE = ['rep.wrTitle', 'rep.ptTitle', 'ops.weekShiftTitle', 'fv.weekTitle', 'fv.gapsTitle', 'sd.kind_woche', 'mk.opgTitle', 'pt.segTitle', 'pt.umsTitle', 'pt.fpwTitle', 'pt.lueTitle', 'fv.whereTitle',
  'lad.faultTitle']; // nur in der Deutschland-Ansicht und nur bei auffällig vielen Störungen
// Überschriften, die kein Abschnitt sind (z. B. der Name der Gemeinde im Bericht)
const SKIP = NOT_SECTIONS.map(k => headingPattern(k)).filter(p => p && p.source.length > 12).map(p => new RegExp(p.source.replace('^', '')));

const hit = (page, view) => page.waitForFunction((v) => {
  const el = document.querySelector(`#view-${v}.active .pal-hit`); if (!el) return null;
  const r = el.getBoundingClientRect(); return r.height > 0 && r.top >= -2 && r.top < innerHeight * 0.75 ? (el.querySelector('h2,h3,summary')?.textContent || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 80) : null;
}, view, { timeout: 6000 }).then(h => h.jsonValue()).catch(() => null);

/** Überschriften im hervorgehobenen Kasten (bzw. er selbst) samt Ids drumherum */
const landed = (page, view) => page.evaluate((v) => {
  const box = document.querySelector(`#view-${v}.active .pal-hit`); if (!box) return { heads: [], ids: [], cls: [] };
  const heads = box.matches('h2,h3,summary') ? [box] : [...box.querySelectorAll('h2,h3,summary')];
  return { heads: heads.map(h => ({ keys: [h.getAttribute('data-i18n'), ...[...h.querySelectorAll('[data-i18n]')].map(e => e.getAttribute('data-i18n'))].filter(Boolean), text: h.textContent || '' })), ids: [box.id], cls: [...box.classList] };
}, view);
const right = (key, got) => got.heads.some(h => [key, ...(ALT_KEYS[key] || [])].some(a => h.keys.includes(a) || headingPattern(a)?.test(norm(h.text))))
  || (!!TARGET[key] && (got.ids.includes(TARGET[key].slice(1)) || got.cls.includes(TARGET[key].slice(1))));

async function ask(page, q, sel = null) {
  await page.keyboard.press('Escape');
  await page.evaluate(() => /** @type {HTMLElement|null} */ (document.activeElement)?.blur());
  await page.keyboard.press('/');
  await page.waitForSelector('#pal-q', { timeout: 8000 });
  await page.fill('#pal-q', q);
  if (!sel) return page.keyboard.press('Enter');
  const li = await page.$(`#pal-list [data-s="${sel}"]`);
  if (!li) { await page.keyboard.press('Escape'); return false; }
  await li.click(); return true;
}

/** @param {import('playwright').Browser} browser @param {number} port @param {{ at: number }} fx @param {(m: string) => void} fail */
export async function searchChecks(browser, port, fx, fail) {
  const ok = (m) => console.log(`✓ ${m}`);
  const noText = new Set(); // fehlende Wörterbuch-Schlüssel (die Seite meldet sie in der Konsole)
  const desk = { port, fx, scope: '08111000', viewport: { width: 1440, height: 900 }, onConsole: (m) => { const k = /Schlüssel fehlt: (.+)$/.exec(m)?.[1]; if (k) noText.add(k); } };
  // 1. Die Frage von Felix, am Rechner und am Handy
  for (const [tag, extra] of /** @type {const} */ ([['Rechner', {}], ['Handy', { viewport: { width: 390, height: 844 }, touch: true }]])) {
    const o = await openFixturePage(browser, { ...desk, ...extra, hash: 'live' });
    await settledText(o.page, 'live');
    await ask(o.page, 'Spots erkennen');
    const got = await hit(o.page, 'ops');
    if (!got || !/Vermutete Deploy-Spots/.test(got) || o.errs.length) fail(`Suche „Spots erkennen“ (${tag}): ${got || 'kein Sprung'} ${o.errs.slice(0, 2).join('; ')}`);
    else ok(`Suche „Spots erkennen“ (${tag}) springt zu „${got}“`);
    await o.close();
  }
  // 2. und 3. Verzeichnis gegen die Seite: je Ansicht erst jeden Eintrag anspringen, dann die gezeichneten Überschriften vergleichen.
  // Drei Seiten nebeneinander, sonst käme der Auftrag „browser“ im CI zu nah an seine 20 Minuten
  const unlisted = [], gone = [], silent = [], wrong = [], fallback = [], errs = [];
  const queue = Object.entries(SECTIONS).sort((a, b) => b[1].length - a[1].length);
  const viewCheck = async (o, view, keys) => {
    for (const key of keys) {
      // das erste Mal aus einer anderen Ansicht, danach von oben in derselben
      const away = key === keys[0] ? (view === 'live' ? 'lab' : 'live') : null;
      await o.page.evaluate((x) => { document.querySelectorAll('.pal-hit, #mp-toast').forEach(e => (e.id === 'mp-toast' ? e.remove() : e.classList.remove('pal-hit'))); if (x) location.hash = x; else scrollTo(0, 0); }, away);
      const listed = await ask(o.page, labelOf(key), `${view}/${key}`);
      if (!listed) { gone.push(`${view}/${key} (nicht in der Trefferliste)`); continue; }
      if (NOT_IN_FIXTURE.includes(key)) { // Ausweichziel oder Meldung
        const answer = await o.page.waitForFunction((v) => !!document.querySelector(`#view-${v}.active .pal-hit`) || !!document.getElementById('mp-toast'), view, { timeout: 8000 }).then(() => true, () => false);
        if (!answer) silent.push(`${view}/${key}`);
        continue;
      }
      if (!(await hit(o.page, view))) { gone.push(`${view}/${key}`); continue; }
      const got = await landed(o.page, view);
      if (right(key, got)) continue;
      if (NEEDS[key]) fallback.push(key); // Auswahl oder Daten fehlen: beim passenden Abschnitt darüber
      else wrong.push(`${view}/${key} → ${got.heads[0]?.text.replace(/\s+/g, ' ').trim().slice(0, 40)}`);
    }
    await settledText(o.page, view, 9000, 9000);
    const heads = await o.page.evaluate((v) => [...document.querySelectorAll(`#view-${v} h2`)].filter(h => /** @type {HTMLElement} */ (h).offsetParent)
      .map(h => ({ keys: [h.getAttribute('data-i18n'), ...[...h.querySelectorAll('[data-i18n]')].map(e => e.getAttribute('data-i18n'))].filter(Boolean), text: h.textContent || '', ids: [h.closest('[id^="fv-"]')?.id || ''] })), view);
    for (const h of heads) {
      const known = keys.some(k => [k, ...(ALT_KEYS[k] || [])].some(a => h.keys.includes(a) || headingPattern(a)?.test(norm(h.text))) || (TARGET[k] && h.ids.includes(TARGET[k].slice(1))));
      if (!known && !SKIP.some(p => p.test(norm(h.text)))) unlisted.push(`${view}: ${h.text.replace(/\s+/g, ' ').trim().slice(0, 60)}`);
    }
  };
  await Promise.all([0, 1, 2].map(async () => {
    const o = await openFixturePage(browser, { ...desk, hash: 'live' });
    await settledText(o.page, 'live');
    for (let next = queue.shift(); next; next = queue.shift()) await viewCheck(o, ...next);
    errs.push(...o.errs);
    await o.close();
  }));
  if (unlisted.length) fail(`Überschriften ohne Eintrag in der Suche (${unlisted.length}): ${unlisted.join(' | ')}`); else ok('jede sichtbare Überschrift aller Ansichten steht in der Suche');
  const total = Object.values(SECTIONS).flat().length;
  if (gone.length || errs.length) fail(`Sprung aus der Suche (${gone.length} von ${total}): ${gone.join(', ')} ${errs.slice(0, 3).join('; ')}`);
  else ok(`Sprung aus der Suche: ${total - NOT_IN_FIXTURE.length} Abschnitte erreicht (davon ${fallback.length} beim Abschnitt darüber, weil erst zu wählen ist: ${fallback.join(', ')})`);
  if (wrong.length) fail(`Sprung an die falsche Stelle: ${wrong.join(' | ')}`); else ok('jeder Sprung landet bei der gesuchten Überschrift');
  if (silent.length) fail(`Suche ohne Antwort bei fehlendem Abschnitt: ${silent.join(', ')}`); else ok(`${NOT_IN_FIXTURE.length} Abschnitte ohne Daten im festen Stand: Ausweichziel oder Meldung`);
  // 4. Disposition ohne Gemeinde: sagen, was fehlt, und nach der Wahl hinspringen
  const d = await openFixturePage(browser, { ...desk, scope: 'DE', hash: 'live' });
  await settledText(d.page, 'live');
  await ask(d.page, 'Spots erkennen');
  const told = await d.page.waitForFunction(() => /Gemeinde wählen/.test(document.getElementById('mp-toast')?.textContent || ''), null, { timeout: 8000 }).then(() => true, () => false);
  await d.page.click('#ops-pick [data-ags="08111000"]').catch(() => {});
  const then = await hit(d.page, 'ops');
  if (!told || !then) fail(`Suche ohne Gemeinde: Hinweis ${told}, Sprung nach der Wahl ${then || 'fehlt'}`); else ok('Suche ohne Gemeinde: Hinweis, nach der Wahl Sprung in den Abschnitt');
  await d.close();
  if (noText.size) fail(`Suche fragt fehlende Texte ab (${noText.size}): ${[...noText].slice(0, 8).join(', ')}`); else ok('Suche ohne fehlende Texte');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { startFixtureServer, FIX } = await import('./fixture-server.mjs');
  const { chromium } = await import('playwright');
  const port = +process.env.BROWSER_PORT || 8766, server = await startFixtureServer(port, {});
  const fx = JSON.parse(await readFile(path.join(FIX, 'FIXTURE.json'), 'utf8')), browser = await chromium.launch();
  let bad = 0;
  await searchChecks(browser, port, fx, (m) => { bad++; console.log(`✗ ${m}`); });
  await browser.close(); server.close?.();
  process.exit(bad ? 1 : 0);
}
