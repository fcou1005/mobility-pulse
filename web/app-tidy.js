// Nach jedem Zeichnen der Ansicht aufräumen, ohne Inhalt wegzunehmen: alles bleibt im Dokument (Hilfsmittel und Druck sehen es ganz).
// Läuft über buildToc (MutationObserver in app.js), wird von app.js nachgeladen (nicht im Startpaket).
// Telefon bis 640 px (Runden X–Z): gekürzte Hinweise, Karten statt Texttabellen, 10 Zeilen je Tabelle.
// Rechner ab 641 px (Runde AA): Tabellen ohne eigenen Scrollkasten mit Kopfzeile unter der Leiste, 20 Zeilen je Tabelle, Abschnittsmenü in der Leiste.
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
// AA-2: am Rechner erst ab 25 Zeilen gekürzt (20 sichtbar, CSS nth-child in index.html)
const ROWS = { phone: [12, 10], pc: [25, 20] };
export const pagerNear = (/** @type {Element} */ w) => { let n = w.nextElementSibling; for (let i = 0; n && i < 2; i++, n = n.nextElementSibling) if (!n.classList.contains('tbl-cut') && /(\bweitere\b|\bmore\b)/i.test(n.matches('button') ? n.textContent || '' : [...n.querySelectorAll('button')].map(b => b.textContent).join(' '))) return true; return false; };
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
  const on = phone(), [max] = ROWS[on ? 'phone' : 'pc'];
  for (const w of /** @type {NodeListOf<HTMLElement>} */ (view.querySelectorAll('.tbl'))) {
    const tb = /** @type {HTMLTableElement|null} */ (w.querySelector(':scope > table')); if (!tb) continue;
    const rows = [...(tb.tBodies[0]?.rows || [])].filter(r => !r.querySelector('td.empty'));
    // AA-1: am Rechner Tabellen, die in die Breite passen, ohne eigenen Scrollkasten (kein Scrollen im Scrollen); die Kopfzeile bleibt unter der Leiste stehen
    if (!on && w.offsetParent) w.classList.toggle('pg', tb.scrollWidth <= w.clientWidth + 2);
    // Karten: Spaltenüberschriften an die Zellen schreiben (bei jedem Zeichnen neu, Sortieren und Filtern ersetzen den Tabellenkörper)
    if (on && w.offsetParent && (w.classList.contains('stack') || stackable(tb, w, rows))) {
      w.classList.add('stack'); w.classList.toggle('st2', (tb.tHead?.rows[0]?.cells.length || 0) === 2);
      const heads = [...(tb.tHead?.rows[0]?.cells || [])], hidden = heads.map(h => getComputedStyle(h).display === 'none'), labels = heads.map(cellText);
      for (const r of rows) [...r.cells].forEach((c, i) => { if (labels[i] && c.dataset.label !== labels[i]) c.dataset.label = labels[i]; c.classList.toggle('st-x', !!hidden[i]); c.classList.toggle('st-l2', labels[i].length > 17); });
    }
    // Zeilen kürzen
    let btn = /** @type {HTMLButtonElement|null} */ (w.nextElementSibling?.classList.contains('tbl-cut') ? w.nextElementSibling : null);
    const long = rows.length > max && (rows.length > (on ? 30 : 60) || !pagerNear(w)) && !!w.offsetParent; // mit eigenem „weitere zeigen“ erst ab 30 (Rechner 60) Zeilen
    if (!long) { if (btn) { btn.remove(); w.classList.remove('cut'); } continue; }
    if (!btn) { btn = document.createElement('button'); btn.type = 'button'; btn.className = 'tbl-cut'; w.after(btn); if (w.dataset.open !== '1') w.classList.add('cut'); }
    const open = !w.classList.contains('cut'), txt = open ? t('ux.rowsLess') : t('ux.rowsAll', { n: fmt(rows.length) });
    if (btn.textContent !== txt) btn.textContent = txt;
    btn.setAttribute('aria-expanded', String(open));
  }
}
export function pass(/** @type {HTMLElement} */ view) { bindHandy(); clampNotes(view); tidyTables(view); secMenu(view); }

// AA-3: Abschnittsmenü in der Leiste (Rechner). Sobald die Sprungleiste „Auf dieser Seite“ oben aus dem Bild ist, zeigt die Leiste den
// Abschnitt, in dem man gerade liest; ein Klick öffnet die Liste aller Abschnitte. Gleiche Ziele wie die Sprungleiste (buildToc in app.js).
let secItems = /** @type {[string, string][]} */ ([]), secToc = /** @type {Element|null} */ (null), secRaf = 0;
function secBox() {
  let box = document.getElementById('secm'); if (box) return box;
  box = document.createElement('div'); box.id = 'secm'; box.className = 'secm'; box.hidden = true;
  box.innerHTML = '<button type="button" id="secm-b" aria-expanded="false" aria-controls="secm-l"><span class="secm-k"></span><span id="secm-c"></span><span aria-hidden="true">▾</span></button><div id="secm-l" class="secm-l" hidden></div>';
  document.getElementById('seg')?.after(box);
  addEventListener('scroll', () => { if (!secRaf) secRaf = requestAnimationFrame(secSpy); }, { passive: true });
  addEventListener('resize', () => { const b = document.getElementById('secm'); if (b) { b.dataset.nofit = ''; b.hidden = true; } if (!secRaf) secRaf = requestAnimationFrame(secSpy); }, { passive: true });
  return box;
}
function secMenu(/** @type {HTMLElement} */ view) {
  const box = secBox(), toc = phone() ? null : view.querySelector(':scope > .toc');
  if (toc !== secToc) { box.dataset.nofit = ''; box.hidden = true; } // neue Ansicht: Platz in der Leiste neu prüfen
  secToc = toc;
  secItems = secToc ? [...secToc.querySelectorAll('[data-toc]')].map(b => [/** @type {HTMLElement} */ (b).dataset.toc || '', b.textContent || '']) : [];
  /** @type {HTMLElement} */ (box.querySelector('.secm-k')).textContent = `${t('ux.onThisPage')}:`;
  const list = /** @type {HTMLElement} */ (box.querySelector('#secm-l')), sig = secItems.map(i => i.join('=')).join('|');
  if (list.dataset.sig !== sig) { list.dataset.sig = sig; list.innerHTML = ''; for (const [id, l] of secItems) { const b = document.createElement('button'); b.type = 'button'; b.dataset.sec = id; b.textContent = l; list.appendChild(b); } }
  secSpy();
}
function secSpy() {
  secRaf = 0; const box = document.getElementById('secm'); if (!box) return;
  const barH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--topbar-h')) || 60;
  const show = !!secToc && secItems.length > 0 && box.dataset.nofit !== '1' && secToc.getBoundingClientRect().bottom < barH;
  if (box.hidden === show) { box.hidden = !show; if (show && !secFit(box)) { box.dataset.nofit = '1'; return; } }
  if (!show) { secOpen(false); return; }
  let cur = secItems[0];
  for (const it of secItems) { const el = document.getElementById(it[0]); if (el && el.getBoundingClientRect().top <= barH + 24) cur = it; }
  const c = /** @type {HTMLElement} */ (box.querySelector('#secm-c')); if (c.textContent !== cur[1]) c.textContent = cur[1];
  box.querySelectorAll('[data-sec]').forEach(b => { if (/** @type {HTMLElement} */ (b).dataset.sec === cur[0]) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
}
// Die Leiste soll einzeilig bleiben: bricht sie mit dem Menü um, erst ohne „Auf dieser Seite:“, sonst ohne Menü (Sprungleiste oben bleibt)
function secFit(/** @type {HTMLElement} */ box) {
  const bar = /** @type {HTMLElement|null} */ (document.querySelector('.topbar')); if (!bar) return true;
  box.hidden = true; const base = bar.offsetHeight; box.hidden = false; box.classList.remove('mini');
  if (bar.offsetHeight > base + 4) { box.classList.add('mini'); if (bar.offsetHeight > base + 4) { box.hidden = true; return false; } }
  return true;
}
function secOpen(/** @type {boolean} */ on) {
  const b = document.getElementById('secm-b'), l = document.getElementById('secm-l'); if (!b || !l || l.hidden === !on) return;
  l.hidden = !on; b.setAttribute('aria-expanded', String(on));
  if (on) /** @type {HTMLElement|null} */ (l.querySelector('[aria-current]') || l.querySelector('button'))?.focus({ preventScroll: true }); // Kopfleiste klebt: Fokus dort soll die Seite nie verschieben
}

let bound = false;
export function bindHandy() {
  if (bound) return; bound = true;
  document.addEventListener('click', (e) => {
    const tgt = /** @type {HTMLElement|null} */ (e.target);
    if (tgt?.closest?.('#secm-b')) { secOpen(!!document.getElementById('secm-l')?.hidden); return; } // AA-3: Abschnittsmenü
    const sb = /** @type {HTMLElement|null} */ (tgt?.closest?.('#secm-l [data-sec]'));
    if (sb) { secOpen(false); const box = document.getElementById(sb.dataset.sec || ''); if (box) { box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); const h = box.querySelector('h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } } return; }
    if (!tgt?.closest?.('#secm')) secOpen(false);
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
  document.addEventListener('keydown', (e) => { // AA-3: Abschnittsmenü mit Pfeiltasten, Esc schließt und gibt den Fokus an den Knopf zurück
    const l = document.getElementById('secm-l'); if (!l || l.hidden) return;
    if (e.key === 'Escape') { secOpen(false); document.getElementById('secm-b')?.focus({ preventScroll: true }); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const bs = [...l.querySelectorAll('button')], i = bs.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement)); if (i < 0) return;
    e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus({ preventScroll: true });
  });
}
