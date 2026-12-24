// Anbieter-Schalter (24.12.2026, E-1): ein Anbieter lässt sich aus dem öffentlichen Datenstand nehmen (Sammler und Live-Abruf)
import * as A from '../lib/pulse-anzeige.js';

let ok = 0, bad = 0;
const assert = (c, m) => { if (c) { ok++; console.log(`ok: ${m}`); } else { bad++; console.log(`FEHLER: ${m}`); } };
const src = [{ id: 'lime_bw', operator: 'Lime' }, { id: 'dott', operator: 'Dott' }, { id: 'lime-berlin', operator: 'lime' }, { id: 'x' }];

assert(A.AUSGEBLENDET.length === 0 && A.sichtbareQuellen(src).length === 4, 'Voreinstellung: alle Anbieter sichtbar, Lime bleibt');
assert(A.sichtbareQuellen(src, ['Lime']).map(s => s.id).join() === 'dott,x', 'Schalter „Lime“: alle Lime-Quellen fallen weg, gleich wie geschrieben');
assert(A.liste(undefined).join() === A.AUSGEBLENDET.join() && A.liste('Lime, Voi').join() === 'Lime,Voi' && A.liste('').length === 0, 'Umgebungsvariable AUSBLENDEN übersteuert die Voreinstellung');

console.log(`\n${ok} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
