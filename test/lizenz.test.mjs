// Lizenz-Assistent (12.12.2026, R-4, lib/pulse-lizenz.js): Urteil je Zweck, Zusammenfassen je Anbieter und Lizenz, Namensnennung, Hinweise
import * as LZ from '../lib/pulse-lizenz.js';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };

const S = [
  { operator: 'Bolt', licenseId: 'CC-BY-4.0', attribution: 'Bolt Technology', url: 'https://x/bolt' },
  { operator: 'Bolt', licenseId: 'CC-BY-4.0', attribution: 'Bolt Technology', url: 'https://x/bolt2' },
  { operator: 'nextbike', licenseId: 'CC0-1.0', url: 'https://x/nb' },
  { operator: 'Tier', licenseId: 'CC-BY-SA-4.0', url: 'https://x/tier' },
  { operator: 'Lime', licenseUrl: 'https://www.li.me/gbfs-terms', url: 'https://x/lime' },
  { operator: 'Dott', url: 'https://gbfs.api.ridedott.com/public/v2/stuttgart/gbfs.json' },
  { operator: 'Voi', url: 'https://api.mobidata-bw.de/sharing/gbfs/voi/gbfs' },
  { operator: 'Hopp', licenseUrl: 'https://hopp.bike/privacy-policy/', url: 'https://x/hopp' },
  { operator: 'Nc', licenseId: 'CC-BY-NC-4.0', url: 'https://x/nc' },
];
const v = (p) => Object.fromEntries(LZ.licenceAdvice(S, p).groups.map(g => [g.operator, g.urteil]));
const I = v('intern'), O = v('oeffentlich'), K = v('kommerziell');
assert(I.Lime === 'ok' && O.Lime === 'nein' && K.Lime === 'nein', `Lime: nur intern (${I.Lime}/${O.Lime}/${K.Lime})`);
assert(I.Nc === 'ok' && O.Nc === 'ok' && K.Nc === 'nein', `CC BY-NC: nicht kommerziell erlaubt, kommerziell nicht (${I.Nc}/${O.Nc}/${K.Nc})`);
assert(I.Dott === 'fragen' && K.Dott === 'fragen' && K.Hopp === 'fragen', `Dott-Direktfeed und Link auf Datenschutz: fragen (${K.Dott}, ${K.Hopp})`);
assert(K.Bolt === 'ok' && K.nextbike === 'ok' && K.Voi === 'ok' && K.Tier === 'ok', 'offene Lizenzen und MobiData BW ohne Angabe: kommerziell erlaubt');
const A = LZ.licenceAdvice(S, 'kommerziell'), AI = LZ.licenceAdvice(S, 'intern');
assert(A.count.ok === 5 && A.count.nein === 2 && A.count.fragen === 2 && A.groups.find(g => g.operator === 'Bolt')?.n === 2, `Zählung je Quelle, Bolt zusammengefasst (${JSON.stringify(A.count)})`);
assert(JSON.stringify(A.attribution) === JSON.stringify(['Bolt Technology (CC-BY-4.0)', 'Tier (CC-BY-SA-4.0)', 'Voi (dl-de/by-2-0)']),
  `Namensnennung ohne CC0, mit Attribution des Feeds, MobiData BW als dl-de/by-2-0 (${A.attribution.join('; ')})`);
assert(A.shareAlike && !A.nc && !AI.shareAlike && AI.nc, 'Hinweise: gleiche Bedingungen beim Weitergeben, nicht kommerziell beim internen Zweck');

console.log(`\n${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
