// Handy-Prüfungen zusätzlich mit WebKit, der Engine von Safari (24.12.2026, N2). Von Hand: npx playwright install webkit, dann node test/webkit.mjs
// (Port 8766 wie test/browser.mjs, nicht gleichzeitig). Ohne WebKit-Browser endet der Lauf mit einem Hinweis statt mit einem Fehler.
import { webkit } from 'playwright';
import { readFileSync } from 'node:fs';
import { startFixtureServer, FIX } from './fixture-server.mjs';
import { handyChecks, handyChecks2 } from './browser-handy.mjs';

let browser;
try { browser = await webkit.launch(); } catch (e) { console.log(`WebKit nicht verfügbar (${String(/** @type {Error} */ (e).message).split('\n')[0]}) – übersprungen`); process.exit(0); }
const fx = JSON.parse(readFileSync(`${FIX}/FIXTURE.json`, 'utf8')), server = await startFixtureServer(8766);
const bad = /** @type {string[]} */ ([]), fail = (/** @type {string} */ m) => { bad.push(m); console.log(`✗ ${m}`); };
for (const run of [handyChecks, handyChecks2]) {
  try { await run(browser, 8766, fx, fail); } catch (e) { fail(`Abbruch: ${String(/** @type {Error} */ (e).message).split('\n')[0]}`); }
}
await browser.close(); /** @type {any} */ (server).close?.();
console.log(bad.length ? `${bad.length} Befunde in WebKit` : 'Handy-Prüfungen in WebKit grün');
process.exit(bad.length ? 1 : 0);
