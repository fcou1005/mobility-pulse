// Am Telefon (bis 640 px) lesbarer machen, ohne Inhalt wegzunehmen: alles bleibt im Dokument (Hilfsmittel und Druck sehen es ganz),
// auf breiteren Bildschirmen ändert sich nichts. Läuft nach jedem Zeichnen der Ansicht (buildToc über den MutationObserver in app.js);
// app.js lädt das Modul nur bei schmalem Bildschirm nach (nicht im Startpaket).
import { t } from './i18n.js';
import { fmt } from './app-core.js';

const phone = () => matchMedia('(max-width:640px)').matches;

// X-6 / Y-2: lange Hinweise und Methodik-Absätze auf drei Zeilen, „mehr“ klappt auf. Gekürzt wird erst ab rund fünf Zeilen,
// damit kein Knopf nur eine Zeile spart. Nur reine Textblöcke (keine Blöcke, Tabellen oder Bedienelemente darin).
const NOTE_SEL = 'p.muted.small, p.small, p.note, p.fv-sub, p.pt-infl, div.note, div.fv-sub, div.sub, div.muted.small, .muted.small > p, #ops-status';
const NOTE_SKIP = '.answer,.toc,.hero,details:not([open]),table,.tile,.empty,.map-legend,.toolbar,.inline-form,.foot,.fv-lead,.view-answer,.data-origin,#notice,.lz-asked';
export function clampNotes(/** @type {HTMLElement} */ view) {
  if (!phone()) return;
  for (const p of /** @type {NodeListOf<HTMLElement>} */ (view.querySelectorAll(NOTE_SEL))) {
    if (p.dataset.cl || !p.offsetParent || p.closest(NOTE_SKIP)) continue;
    if (p.querySelector('p,div,ul,ol,table,button,input,select,textarea,details') || /flex|grid/.test(getComputedStyle(p).display)) { p.dataset.cl = '0'; continue; }
    p.dataset.cl = '1';
    const lh = parseFloat(getComputedStyle(p).lineHeight) || 20;
    p.classList.add('clamp'); if (p.scrollHeight <= p.clientHeight + lh * 1.5) { p.classList.remove('clamp'); continue; }
    const b = document.createElement('button'); b.type = 'button'; b.className = 'clamp-more'; b.textContent = t('ux.more'); b.setAttribute('aria-expanded', 'false'); p.after(b);
  }
}

// Y-1: lange Tabellen am Telefon mit den ersten 10 Zeilen, darunter „Alle n Zeilen zeigen“. Tabellen mit eigenem „weitere zeigen“ erst ab 30 Zeilen.
// Y-3: Texttabellen (3–8 Spalten, lange Texte oder hohe Zeilen, breiter als der Bildschirm) als Karten: je Zeile ein Block, jede Zelle mit ihrer
// Spaltenüberschrift links daneben. Zahlentabellen bleiben Tabellen (erste Spalte fest, seitlich wischen).
const ROWS_MAX = 12, ROWS_SHOW = 10;
const pagerNear = (/** @type {Element} */ w) => { let n = w.nextElementSibling; for (let i = 0; n && i < 2; i++, n = n.nextElementSibling) if (!n.classList.contains('tbl-cut') && /(\bweitere\b|\bmore\b)/i.test(n.matches('button') ? n.textContent || '' : [...n.querySelectorAll('button')].map(b => b.textContent).join(' '))) return true; return false; };
const cellText = (/** @type {Element} */ th) => { const c = /** @type {Element} */ (th.cloneNode(true)); c.querySelectorAll('.sort-ind,.arrow,sup,svg').forEach(x => x.remove()); return (c.textContent || '').replace(/[▲▼↑↓⇅]/g, '').replace(/\s+/g, ' ').trim(); };
function stackable(/** @type {HTMLTableElement} */ tb, /** @type {HTMLElement} */ w, /** @type {HTMLTableRowElement[]} */ rows) {
  const hr = tb.tHead?.rows; if (!hr || hr.length !== 1 || !rows.length) return false;
  const n = hr[0].cells.length; if (n < 2 || n > 8 || [...hr[0].cells].some(c => c.colSpan > 1)) return false;
  if (rows.some(r => r.cells.length !== n || [...r.cells].some(c => c.colSpan > 1 || c.rowSpan > 1 || c.tagName === 'TH'))) return false;
  const lens = rows.flatMap(r => [...r.cells].slice(1).map(c => (c.textContent || '').trim().length)); const avg = lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length);
  if (n === 2) return avg >= 80; // Begriff und langer Text: Text unter den Begriff statt in eine schmale Spalte
  if (tb.scrollWidth <= w.clientWidth + 40) return false;
  const rowH = (tb.tBodies[0]?.getBoundingClientRect().height || 0) / rows.length;
  return avg >= 20 || rowH >= 120;
}
export function tidyTables(/** @type {HTMLElement} */ view) {
  const on = phone();
  for (const w of /** @type {NodeListOf<HTMLElement>} */ (view.querySelectorAll('.tbl'))) {
    const tb = /** @type {HTMLTableElement|null} */ (w.querySelector(':scope > table')); if (!tb) continue;
    const rows = [...(tb.tBodies[0]?.rows || [])].filter(r => !r.querySelector('td.empty'));
    // Karten: Spaltenüberschriften an die Zellen schreiben (bei jedem Zeichnen neu, Sortieren und Filtern ersetzen den Tabellenkörper)
    if (on && w.offsetParent && (w.classList.contains('stack') || stackable(tb, w, rows))) {
      w.classList.add('stack'); w.classList.toggle('st2', (tb.tHead?.rows[0]?.cells.length || 0) === 2);
      const heads = [...(tb.tHead?.rows[0]?.cells || [])], hidden = heads.map(h => getComputedStyle(h).display === 'none'), labels = heads.map(cellText);
      for (const r of rows) [...r.cells].forEach((c, i) => { if (labels[i] && c.dataset.label !== labels[i]) c.dataset.label = labels[i]; c.classList.toggle('st-x', !!hidden[i]); c.classList.toggle('st-l2', labels[i].length > 17); });
    }
    // Zeilen kürzen
    let btn = /** @type {HTMLButtonElement|null} */ (w.nextElementSibling?.classList.contains('tbl-cut') ? w.nextElementSibling : null);
    const long = on && rows.length > ROWS_MAX && (rows.length > 30 || !pagerNear(w)) && !!w.offsetParent; // mit eigenem „weitere zeigen“ erst ab 30 Zeilen
    if (!long) { if (btn) { btn.remove(); w.classList.remove('cut'); } continue; }
    if (!btn) { btn = document.createElement('button'); btn.type = 'button'; btn.className = 'tbl-cut'; w.after(btn); if (w.dataset.open !== '1') w.classList.add('cut'); }
    const open = !w.classList.contains('cut'), txt = open ? t('ux.rowsLess') : t('ux.rowsAll', { n: fmt(rows.length) });
    if (btn.textContent !== txt) btn.textContent = txt;
    btn.setAttribute('aria-expanded', String(open));
  }
}
export function phonePass(/** @type {HTMLElement} */ view) { bindHandy(); clampNotes(view); tidyTables(view); }

let bound = false;
export function bindHandy() {
  if (bound) return; bound = true;
  document.addEventListener('click', (e) => {
    const tgt = /** @type {HTMLElement|null} */ (e.target);
    const nl = tgt?.closest?.('#nav a'); // Z-1: Tipp auf den Bereich, in dessen Startansicht man schon ist, führt nach oben
    if (nl && nl.getAttribute('href') === location.hash && scrollY > 0) { e.preventDefault(); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
    const b = tgt?.closest?.('button.clamp-more'), p = b?.previousElementSibling; // „mehr“ / „weniger“ unter gekürzten Hinweisen
    if (b && p?.classList.contains('clamp')) { const open = p.classList.toggle('open'); b.setAttribute('aria-expanded', String(open)); b.textContent = t(open ? 'ux.less' : 'ux.more'); return; }
    const c = tgt?.closest?.('button.tbl-cut'), w = /** @type {HTMLElement|null} */ (c?.previousElementSibling); // alle Zeilen / weniger
    if (!c || !w?.classList.contains('tbl')) return;
    const cut = w.classList.toggle('cut'); w.dataset.open = cut ? '0' : '1';
    const n = [...(w.querySelector('table')?.tBodies[0]?.rows || [])].filter(r => !r.querySelector('td.empty')).length;
    c.textContent = cut ? t('ux.rowsAll', { n: fmt(n) }) : t('ux.rowsLess'); c.setAttribute('aria-expanded', String(!cut));
    if (cut) w.scrollIntoView({ block: 'nearest' });
  });
}
