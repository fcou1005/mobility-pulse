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

// Fahrzeuge nach Urteil (S-1): bestes Urteil je Gemeinde und Anbieter (Spiegel mit offener Lizenz zählt), ohne Quelle „fragen“
{ const R = [{ operator: 'Dott', url: 'https://gbfs.api.ridedott.com/public/v2/stuttgart/gbfs.json', municipalities: ['S', 'B'] },
    { operator: 'Dott', licenseId: 'dl-de/by-2-0', url: 'https://api.mobidata-bw.de/x', municipalities: ['S'] }, { operator: 'Lime', licenseUrl: 'https://www.li.me/gbfs-terms', municipalities: ['S'] },
    { operator: 'Alt', licenseId: 'CC0-1.0', status: 'retired', municipalities: ['S'] }];
  const M = { S: { operators: { Dott: { total: 100 }, Lime: { total: 50 }, Alt: { total: 5 } } }, B: { operators: { Dott: { total: 200 } } } };
  const K = LZ.vehicleCoverage(R, M, 'kommerziell'), KS = LZ.vehicleCoverage(R, M, 'kommerziell', { ags: 'S' }), I = LZ.vehicleCoverage(R, M, 'intern', { ags: 'S' });
  assert(K.ok === 100 && K.fragen === 205 && K.nein === 50 && K.total === 355 && KS.total === 155 && I.ok === 150 && I.fragen === 5,
    `Fahrzeuge: Dott in S über MobiData erlaubt, in B nur Direktfeed (fragen), Lime kommerziell nicht, stillgelegte Quelle zählt nicht (${JSON.stringify({ ...K, byOp: undefined })})`); }
// Anfrage-Text (S-2): Anbieter, Feeds, Zweck, ohne Lizenz vs. eigene Bedingungen, Englisch
{ const d = LZ.requestText({ operator: 'Zeus', feeds: ['https://z/gbfs.json'], why: 'ohne Angabe', purpose: 'kommerziell' }), e = LZ.requestText({ operator: 'Bird', feeds: ['https://b/1', 'https://b/2'], why: 'eigene Bedingungen des Betreibers', purpose: 'oeffentlich', lang: 'en' });
  const c = LZ.requestText({ operator: 'Dott', feeds: ['https://api.citybik.es/v2/networks/dott-aachen', 'https://gbfs.api.ridedott.com/public/v2/berlin/gbfs.json'], purpose: 'intern' });
  assert(!/citybik/.test(c) && /ridedott/.test(c) && /Ihr Feed\n/.test(c), 'Anfrage nennt die eigenen Feeds des Anbieters, nicht Kopien in Verzeichnissen');
  assert(/^Betreff: Lizenz für Ihren öffentlichen GBFS-Feed \(Zeus\)/.test(d) && /Ihr Feed\n- https:\/\/z\/gbfs\.json\nnennt keine Lizenz\./.test(d) && /kommerzielle Nutzung zusammengefasster Zahlen/.test(d) && /\[Name\]$/.test(d)
    && /Your feeds\n- https:\/\/b\/1\n- https:\/\/b\/2\nrefer to your own terms\./.test(e) && /non-commercial publication/.test(e), 'Anfrage-Text deutsch und englisch'); }

// Lizenz-Wächter (T-1): erster Lauf merkt nur; neue Angabe zählt nach 3 Läufen in Folge; Rückfall unterbricht; ausgefallene Quellen zählen nicht
{ const src = (lic, status = 'live', id = 'dott-berlin', m = ['11000000']) => ({ id, operator: 'Dott', url: 'https://gbfs.api.ridedott.com/public/v2/berlin/gbfs.json', status, municipalities: m, ...(lic ? { licenseId: lic } : {}) });
  let W = LZ.licenceWatch(null, [src(null), src(null, 'live', 'dott-koeln', ['05315000'])], { now: 1 }); const first = W.changes.length;
  W = LZ.licenceWatch(W.state, [src('CC-BY-4.0'), src('CC-BY-4.0', 'live', 'dott-koeln', ['05315000'])], { now: 2 }); const c2 = W.changes.length;
  W = LZ.licenceWatch(W.state, [src(null, 'down'), src('CC-BY-4.0', 'live', 'dott-koeln', ['05315000'])], { now: 3 }); // Berlin aus: zählt nicht, bleibt in Beobachtung
  W = LZ.licenceWatch(W.state, [src('CC-BY-4.0'), src(null, 'live', 'dott-koeln', ['05315000'])], { now: 4 }); // Köln fällt zurück: Beobachtung endet
  const c4 = W.changes.length; W = LZ.licenceWatch(W.state, [src('CC-BY-4.0')], { now: 5 });
  const ch = W.changes, A = LZ.licenceAlarms(ch, { now: 5, name: (a) => ({ '11000000': 'Berlin' })[a] || a });
  assert(first === 0 && c2 === 0 && c4 === 0 && ch.length === 1 && ch[0].id === 'dott-berlin' && ch[0].kFrom === 'nein' && ch[0].kTo === 'ja' && W.state.cur['dott-koeln'] === ' | ' && !W.state.pend['dott-koeln'] && W.state.log.length === 1,
    `Lizenz-Wächter: Berlin nach 3 Läufen (Ausfall dazwischen zählt nicht), Köln fiel zurück (${JSON.stringify(ch.map(c => [c.id, c.from, c.to, c.kFrom, c.kTo]))})`);
  assert(A.items.length === 1 && A.items[0].ags === '11000000' && A.items[0].kind === 'lizenz' && A.items[0].level === 'info' && A.pushes.length === 1
    && A.items[0].title === 'Lizenz geändert: Dott (Berlin)' && A.items[0].text.startsWith('Der Feed von Dott nennt jetzt CC-BY-4.0 (vorher ohne Angabe). Kommerzielle Nutzung: erlaubt (vorher nicht erlaubt).'),
    `Feed-Eintrag und Push: ${A.items[0]?.title} – ${A.items[0]?.text}`); }

// ---------- U-2 gemerkte Anfragen ----------
{
  const dott0 = LZ.opVerdict(S, 'Dott', 'kommerziell');
  assert(dott0?.urteil === 'fragen' && dott0.licence === null && LZ.opVerdict(S, 'Gibtsnicht', 'kommerziell') === null, `U-2: Stand eines Anbieters (${JSON.stringify(dott0)})`);
  assert(LZ.opVerdict([...S, { operator: 'Dott', licenseId: 'CC0-1.0', url: 'https://x/dott-neu' }], 'Dott', 'kommerziell')?.urteil === 'ok', 'U-2: bestes Urteil unter mehreren Quellen');
  const asked = { Dott: { at: '2026-12-10', purpose: 'kommerziell', urteil: 'fragen', licence: null }, Lime: { at: '2026-12-12', purpose: 'intern', urteil: 'ok', licence: 'li.me/gbfs-terms' },
    Hopp: { at: 'gestern', purpose: 'kommerziell', urteil: 'fragen', licence: null }, Weg: { at: '2026-12-01', purpose: 'oeffentlich', urteil: 'fragen', licence: null } };
  const st = LZ.askedStatus(asked, S, { today: '2026-12-13' }), by = Object.fromEntries(st.map(x => [x.operator, x]));
  assert(!by.Hopp && st.length === 3, 'U-2: Einträge ohne gültiges Datum fallen weg');
  assert(by.Dott.days === 3 && !by.Dott.changed && by.Lime.days === 1, `U-2: Tage seit der Anfrage, unverändert (${by.Dott.days}, ${by.Lime.days})`);
  assert(by.Weg.changed && by.Weg.now === null && st[0].operator === 'Weg', 'U-2: Anbieter ohne Quelle gilt als geändert und steht oben');
  const st2 = LZ.askedStatus(asked, [...S, { operator: 'Dott', licenseId: 'CC0-1.0', url: 'https://x/dott-neu' }], { today: '2026-12-13' }).find(x => x.operator === 'Dott');
  assert(st2.changed && st2.now.urteil === 'ok' && st2.now.licence === 'CC0-1.0', `U-2: neue Lizenz beim Anbieter wird erkannt (${JSON.stringify(st2.now)})`);
  // Anfrage zum Direktfeed: ein offener Spiegel desselben Anbieters ändert nichts; erst eine Lizenz am angefragten Feed
  const mirror = [...S, { operator: 'Dott', licenseId: 'CC0-1.0', url: 'https://x/dott-spiegel' }], ad = { Dott: { ...asked.Dott, feeds: ['https://gbfs.api.ridedott.com/public/v2/stuttgart/gbfs.json'] } };
  assert(!LZ.askedStatus(ad, mirror, { today: '2026-12-13' })[0].changed && LZ.askedStatus({ Dott: asked.Dott }, mirror, { today: '2026-12-13' })[0].changed, 'U-2: nur die angefragten Feeds zählen (Spiegel überdeckt nicht)');
  const lic = S.map(r => (r.operator === 'Dott' ? { ...r, licenseId: 'CC-BY-4.0' } : r)), s3 = LZ.askedStatus(ad, lic, { today: '2026-12-13' })[0];
  assert(s3.changed && s3.now.urteil === 'ok' && s3.now.licence === 'CC-BY-4.0', `U-2: Lizenz am angefragten Feed erkannt (${JSON.stringify(s3.now)})`);
  assert(LZ.askedStatus(null, S, { today: '2026-12-13' }).length === 0 && LZ.askedStatus({ x: null }, S, { today: '2026-12-13' }).length === 0, 'U-2: leerer oder kaputter Speicher');
}

console.log(`\n${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
