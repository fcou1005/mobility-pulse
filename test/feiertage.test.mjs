// Feiertage und besondere Tage (24.12.2026, lib/pulse-feiertage.js): Grundlage der Hinweise in Prognose und Disposition
import * as F from '../lib/pulse-feiertage.js';

let ok = 0, bad = 0;
const assert = (c, m) => { if (c) { ok++; console.log(`ok: ${m}`); } else { bad++; console.log(`FEHLER: ${m}`); } };
const cal = { version: 1, from: '2026-01-01', to: '2027-12-31', states: { BW: { '2026-12-25': 'H', '2026-12-26': 'H', '2026-12-28': 'F', '2027-01-01': 'H', '2027-01-06': 'H' } } };

assert(F.specialDay('2026-12-24', 'BW', cal) === 'christmasEve' && F.specialDay('2026-12-31', 'BW', cal) === 'newYearsEve', 'Heiligabend und Silvester zählen, obwohl sie keine gesetzlichen Feiertage sind');
assert(F.specialDay('2026-12-25', 'BW', cal) === 'christmas' && F.specialDay('2026-12-26', 'BW', cal) === 'boxingDay' && F.specialDay('2027-01-01', 'BW', cal) === 'newYear' && F.specialDay('2027-01-06', 'BW', cal) === 'epiphany', 'gesetzliche Feiertage mit Namen');
assert(F.specialDay('2027-01-06', 'BE', null) === null && F.specialDay('2026-12-27', 'BW', cal) === null && F.specialDay('2026-12-28', 'BW', cal) === null, 'anderes Land, Sonntag und Ferientag: kein besonderer Tag');
assert(F.specialDay('2026-12-25', null, null) === 'christmas' && F.specialDay('2027-01-06', null, null) === null, 'Deutschland gesamt: nur Feiertage aller Länder');
const up = F.upcomingSpecial('2026-12-24', { land: 'BW', calendar: cal });
assert(up.map(x => `${x.day.slice(5)}:${x.id}`).join(' ') === '12-24:christmasEve 12-25:christmas 12-26:boxingDay', `die nächsten drei Tage: ${up.map(x => x.id).join()}`);
assert(F.upcomingSpecial('2026-12-28', { land: 'BW', calendar: cal, days: 7 }).map(x => x.id).join() === 'newYearsEve,newYear', 'Silvester und Neujahr innerhalb einer Woche');
assert(F.upcomingSpecial('2026-11-13', { land: 'BW', calendar: cal }).length === 0, 'ohne besondere Tage: leer');
assert(F.holidayDay('2026-12-25', 'BW', cal) && F.holidayDay('2026-12-24', 'BW', cal) && !F.holidayDay('2026-12-27', 'BW', cal) && !F.holidayDay('2026-12-31', 'BW', cal), 'Feiertagsbetrieb: Feiertage und Heiligabend, nicht Sonntag und nicht Silvester');
assert(F.schoolHoliday('2026-12-28', 'BW', cal) && !F.schoolHoliday('2026-12-25', 'BW', cal) && !F.schoolHoliday('2026-12-28', null, cal), 'Schulferien nur mit Land und an Werktagen');
// Saisonpause: Verleiher, die im Winter planmäßig nichts aufstellen
assert(F.winterMonth('2026-12-24') && F.winterMonth('2027-02-28') && F.winterMonth('2026-11-01') && !F.winterMonth('2027-04-01'), 'Wintermonate November bis März');

console.log(`\n${ok} ok, ${bad} Fehler`);
process.exit(bad ? 1 : 0);
