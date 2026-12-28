// Runde AK: Fachbegriffe in Spaltenköpfen (web/app-gloss.js) – jeder Begriff hat Kopf-Texte und Erklärung in beiden Sprachen, und jeder
// Kopf-Text kommt so in der Oberfläche vor (sonst greift die Erklärung nie, etwa nach einer Umbenennung im Wörterbuch).
import { readFileSync, readdirSync } from 'node:fs';
import * as I from '../web/i18n.js';
import { DE, EN } from '../web/i18n-dict.js';
import { GLOSS_TERMS } from '../web/app-gloss.js';
import { AHP } from '../lib/pulse-ops-model.js';

let ok = 0, bad = 0;
const assert = (c, m) => { if (c) { ok++; console.log(`ok: ${m}`); } else { bad++; console.log(`FEHLER: ${m}`); } };
await I.ensureI18n(['gl']);
const src = readdirSync(new URL('../web/', import.meta.url)).filter(f => f.endsWith('.js') && !/^i18n-(de|en)-/.test(f)).map(f => readFileSync(new URL(`../web/${f}`, import.meta.url), 'utf8')).join('\n');
const views = new Set(['live', 'stadt', 'prognose', 'oepnv', 'laden', 'signals', 'ops', 'spots', 'zonen', 'prognose-spots', 'usage', 'lab', 'staedte', 'vergleich', 'laender', 'bericht', 'marktindex', 'auflagen', 'sources', 'status', 'prognose-basis', 'begriffe']);
for (const [lg, D] of [['de', DE], ['en', EN]]) {
  const vals = new Set(Object.entries(D).filter(([k]) => !k.startsWith('gl.')).map(([, s]) => s.replace(/[▲▼↑↓→←]/g, '').trim()));
  const miss = [], noDef = [], unused = [];
  for (const [id, vs, ref] of GLOSS_TERMS) {
    const l = D[`gl.${id}.l`], def = D[ref || `gl.${id}`];
    if (!l) miss.push(id);
    if (!def || def.length < 20) noDef.push(id);
    for (const x of (l || '').split('|')) if (!vals.has(x) && !src.includes(`'${x}'`) && !src.includes(`>${x}<`)) unused.push(`${id}: ${x}`);
    for (const v of vs.split(' ').filter(Boolean)) if (!views.has(v)) unused.push(`${id}: Ansicht ${v}`);
  }
  assert(!miss.length && !noDef.length, `Begriffe (${lg}): ${GLOSS_TERMS.length} mit Kopf-Texten und Erklärung${miss.length || noDef.length ? ` – fehlt: ${[...miss, ...noDef].join(', ')}` : ''}`);
  assert(!unused.length, `Begriffe (${lg}): jeder Kopf-Text steht so in der Oberfläche${unused.length ? ` – nicht gefunden: ${unused.join(', ')}` : ''}`);
}
// gleiche Wörter mit anderer Bedeutung: je Ansicht nur ein Eintrag je Kopf-Text
for (const [lg, D] of [['de', DE], ['en', EN]]) {
  const seen = new Map(), dup = [];
  for (const [id, vs] of GLOSS_TERMS) for (const v of (vs || [...views].join(' ')).split(' ')) for (const x of (D[`gl.${id}.l`] || '').split('|')) { const k = `${v}|${x}`; if (seen.has(k) && seen.get(k) !== id) dup.push(`${k} (${seen.get(k)}, ${id})`); seen.set(k, id); }
  assert(!dup.length, `Begriffe (${lg}): kein Kopf-Text in einer Ansicht doppelt belegt${dup.length ? ` – ${dup.join(', ')}` : ''}`);
}
// AK-2: Score und Faktoren der Deploy-Spots nennen die Faktoren des Modells (vorher im Deutschen noch „U = Unterversorgung“)
assert(DE['html.score'].includes('Δ, N, Ö, A') && DE['html.factors'].includes(`Δ = ${AHP.labels.outflow}`) && !/Unterversorgung/.test(DE['html.factors']) && EN['html.factors'].includes('Δ = net outflow'),
  'Score und Faktoren erklären Δ, N, Ö, A wie das Modell');
console.log(`${bad ? '✗' : '✓'} gloss: ${ok} ok, ${bad} fehlgeschlagen`);
process.exit(bad ? 1 : 0);
