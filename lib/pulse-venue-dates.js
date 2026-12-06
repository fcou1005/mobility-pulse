// Terminkarten mit Datum als Text (6.12.2026, für lib/pulse-venue-scan.js): Programmseiten ohne schema.org und ohne <time> schreiben das Datum
// meist aus – „12 DEC 2026“, „12. Dezember“, „12 de diciembre“, „sam. 12 déc.“, „12.12.2026“, „2026年12月12日“. Gelesen werden Tag und Monat in
// 14 Sprachen (Englisch, Deutsch, Französisch, Spanisch, Italienisch, Niederländisch, Portugiesisch, Schwedisch, Dänisch/Norwegisch, Polnisch,
// Tschechisch, Finnisch, Ungarisch, Türkisch) und Zahlen (T.M.J, J-M-T, J年M月T日); ohne Jahr gilt der nächste solche Tag ab heute.
// Eine Karte ist das kleinste Element (li, article, a, div, tr, section, dd) mit 12–320 Zeichen, einem Datum, einem Link oder einer Überschrift;
// die Seite zählt erst ab DATES.minCards Karten mit mindestens zwei verschiedenen Tagen (eine Liste, kein einzelnes Datum im Fließtext).
export const DATES = Object.freeze({ minCards: 3, minDays: 2, minLen: 12, maxLen: 320, maxCards: 400 });

const MONTH_NAMES = [
  'january jan januar jänner janvier janv enero ene gennaio gen januari janeiro stycznia styczeń sty ledna leden led tammikuuta tammikuu tammi január ocak oca',
  'february feb februar feber février févr fevrier febrero febbraio februari fevereiro fev lutego luty lut února únor úno helmikuuta helmikuu helmi február febr şubat şub',
  'march mar märz mär maerz mars marzo maart mrt março marts marca marzec března březen bře maaliskuuta maaliskuu maalis március márc mart',
  'april apr avril avr abril abr aprile kwietnia kwiecień kwi dubna duben dub huhtikuuta huhtikuu huhti április ápr nisan nis',
  'may mai mayo maggio mag mei maio maj maja května květen kvě toukokuuta toukokuu touko május máj mayıs',
  'june jun juni juin junio giugno giu junho czerwca czerwiec cze června červen čvn kesäkuuta kesäkuu kesä június jún haziran haz',
  'july jul juli juillet juil julio luglio lug julho lipca lipiec lip července červenec čvc heinäkuuta heinäkuu heinä július júl temmuz tem',
  'august aug août aout agosto ago augustus augusti sierpnia sierpień sie srpna srpen srp elokuuta elokuu elo augusztus ağustos ağu',
  'september sep sept septembre septiembre settembre set setembro września wrzesień wrz září zář syyskuuta syyskuu syys szeptember szept eylül eyl',
  'october oct oktober okt octobre octubre ottobre ott outubro out października październik paź října říjen říj lokakuuta lokakuu loka október ekim eki',
  'november nov novembre noviembre novembro listopada listopad lis listopadu marraskuuta marraskuu marras kasım kas',
  'december dec dezember dez décembre déc decembre diciembre dic dicembre dezembro desember grudnia grudzień gru prosince prosinec pro joulukuuta joulukuu joulu aralık ara',
];
const MONTH = new Map(MONTH_NAMES.flatMap((s, i) => s.split(' ').map(n => [n, i + 1])));
const pad = (x) => String(x).padStart(2, '0');
const valid = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= 31 && new Date(Date.UTC(y, m - 1, d)).getUTCDate() === d;
/** Tag ohne Jahr: der nächste solche Tag ab heute */
const nextYear = (m, d, today) => { const y = +today.slice(0, 4); for (const yy of [y, y + 1]) { const s = `${yy}-${pad(m)}-${pad(d)}`; if (valid(yy, m, d) && s >= today) return s; } return null; };
const L = '\\p{L}';
/** @type {[RegExp, (x: RegExpExecArray) => [string|null|undefined, number|undefined, number]][]} */
const RE = [
  // Tag Monat [Jahr]: „12 Dec 2026“, „12. Dezember“, „12 de diciembre de 2026“, „12-dec“
  [new RegExp(`(?<![\\d${L}])(\\d{1,2})(?:\\.|er|e|º)?[\\s.\\-/]*(?:de\\s+)?(${L}{3,12})\\.?(?:[\\s,]+(?:de\\s+)?(\\d{4}))?(?![${L}])`, 'giu'), (x) => [x[3], MONTH.get(x[2].toLowerCase()), +x[1]]],
  // Monat Tag [Jahr]: „Dec 12, 2026“, „December 12th“
  [new RegExp(`(?<![${L}])(${L}{3,12})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?![\\d${L}])(?:,?\\s+(\\d{4}))?`, 'giu'), (x) => [x[3], MONTH.get(x[1].toLowerCase()), +x[2]]],
  // Zahlen: T.M.JJJJ, T/M/JJ, T-M-JJJJ
  [/(?<![\d.])(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?![\d])/g, (x) => [x[3].length === 2 ? `20${x[3]}` : x[3], +x[2], +x[1]]],
  // J-M-T, J/M/T, J年M月T日
  [/(?<!\d)(\d{4})\s*[./\-年]\s*(\d{1,2})\s*[./\-月]\s*(\d{1,2})日?(?!\d)/g, (x) => [x[1], +x[2], +x[3]]],
  // M月T日 (Japanisch ohne Jahr)
  [/(?<!\d)(\d{1,2})月(\d{1,2})日/g, (x) => [null, +x[1], +x[2]]],
];
/**
 * Alle Tage im Text zwischen today und maxDay (ISO, in der Reihenfolge im Text, ohne Doppel) und die Stellen, an denen sie stehen.
 * @param {string} text @param {string} today @param {string} maxDay
 */
export function findDates(text, today, maxDay) {
  const out = new Map(), hits = [];
  for (const [re, f] of RE) {
    re.lastIndex = 0; let x;
    while ((x = re.exec(text))) {
      const [yy, m, d] = f(x); if (!m || !d) continue;
      const day = yy ? (valid(+yy, m, d) ? `${yy}-${pad(m)}-${pad(d)}` : null) : nextYear(m, d, today);
      if (day && day >= today && day <= maxDay) hits.push({ day, at: x.index, len: x[0].length, w: x[0] });
    }
  }
  // Treffer nach Stelle; überlappende (Monat Tag in „15 Dec 7.30“) zählen nicht, der längere bzw. frühere gewinnt
  hits.sort((a, b) => a.at - b.at || b.len - a.len); let end = -1;
  for (const h of hits) { if (h.at < end) continue; end = h.at + h.len; if (!out.has(h.day)) out.set(h.day, h.w); }
  return [...out];
}
const TIME = /(?<![\d:])([01]?\d|2[0-3])(?::|h|\.(?=\d\d\s*(?:uhr|h\b|[ap]\.?m\b)))([0-5]\d)(?![\d])(?:\s*([ap])\.?m\b\.?)?|(?<![\d:.])(\d{1,2})\s*([ap])\.?m\b/i; // „5:30pm“ = 17:30 (6.12.2026: OVO Arena)
const CARD = new Set(['li', 'article', 'a', 'div', 'tr', 'section', 'dd']);
const SKIP = /^(tickets?|more|plus|meer|mehr|infos?|details?|buy|kaufen|koop|acheter|comprar|biglietti|read more|lees meer|en savoir plus|weiterlesen|book now|sold out|ausverkauft|complet|agotado)$/i;
const sp = (s) => s.replace(/&nbsp;|&#160;|&#xa0;| /gi, ' ').replace(/&amp;/g, '&').replace(/&#8211;|&ndash;/g, '–').replace(/&#039;|&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
/**
 * Terminkarten mit Datum als Text → [{ name, start ('YYYY-MM-DD' oder 'YYYY-MM-DDTHH:MM'), place: '', url, type: null }]; leer, solange die Seite
 * keine Liste ist (DATES.minCards Karten, DATES.minDays Tage).
 * @param {any} tree lib/pulse-context.js htmlTree @param {string} baseUrl @param {{ today: string, maxDay: string }} o
 */
export function textDateEvents(tree, baseUrl, { today, maxDay }) {
  /** @type {{ name: string, start: string, place: string, url: string, type: null }[]} */ const cards = [];
  const abs = (u) => { try { const x = new URL(u, baseUrl); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };
  // von unten: Text je Element einmal (raw-Knoten wie script/style ohne Text); eine Karte nur, wenn kein Kind schon eine ist
  const visit = (n) => {
    if (typeof n === 'string') return { text: n, card: false, h: null, a: null };
    if (n.raw) return { text: '', card: false, h: null, a: null };
    let text = '', card = false, h = /^h[1-5]$/.test(n.tag) ? n : null, a = n.tag === 'a' && n.attrs.href ? n : null; const parts = [];
    for (const c of n.children) { const r = visit(c); parts.push(r.text); card ||= r.card; h ||= r.h; a ||= r.a; if (cards.length >= DATES.maxCards) break; }
    text = parts.join(' ');
    if (card || !CARD.has(n.tag) || cards.length >= DATES.maxCards) return { text, card, h, a };
    const t = sp(text); if (t.length < DATES.minLen || t.length > DATES.maxLen || (!h && !a)) return { text, card, h, a };
    const ds = findDates(t, today, maxDay); if (!ds.length) return { text, card, h, a };
    const [day, at] = ds[0], tm = TIME.exec(t.slice(t.indexOf(at)));
    const ap = tm ? tm[3] || tm[5] : null, h0 = tm ? (tm[1] != null ? +tm[1] : +tm[4]) : null, hh = h0 == null ? null : ap ? (h0 % 12) + (/p/i.test(ap) ? 12 : 0) : h0, mm = tm ? (tm[2] != null ? +tm[2] : 0) : null;
    const named = [h, a].map(x => (x ? sp(textOfNode(x)) : '')).map(s => ds.reduce((acc, [, w]) => acc.replace(w, ''), s).replace(TIME, '').replace(/^[\s·|,–-]+|[\s·|,–-]+$/g, '').trim()).find(s => s.length >= 3 && !SKIP.test(s) && /\p{L}{2}/u.test(s));
    const rest = ds.reduce((acc, [, w]) => acc.replace(w, ' '), t).replace(TIME, ' ').replace(/\s+/g, ' ').trim();
    const name = (named || rest).slice(0, 140); if (name.length < 3 || SKIP.test(name)) return { text, card: false, h, a };
    cards.push({ name, start: hh != null && hh < 24 ? `${day}T${pad(hh)}:${pad(mm)}` : day, place: '', url: (a && abs(a.attrs.href)) || baseUrl, type: null });
    return { text, card: true, h, a };
  };
  visit(tree);
  const seen = new Set(), uniq = cards.filter(c => { const k = `${c.name}|${c.start}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return uniq.length >= DATES.minCards && new Set(uniq.map(c => c.start.slice(0, 10))).size >= DATES.minDays ? uniq : [];
}
const textOfNode = (n) => (typeof n === 'string' ? n : n.raw ? '' : n.children.map(textOfNode).join(' '));
