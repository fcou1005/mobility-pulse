// Nach jedem Zeichnen der Ansicht aufräumen, ohne Inhalt wegzunehmen: alles bleibt im Dokument (Hilfsmittel und Druck sehen es ganz).
// Läuft über buildToc (MutationObserver in app.js), wird von app.js nachgeladen (nicht im Startpaket).
// Telefon bis 640 px (Runden X–Z): gekürzte Hinweise, Karten statt Texttabellen, 10 Zeilen je Tabelle.
// Rechner ab 641 px (Runde AA): Tabellen ohne eigenen Scrollkasten mit Kopfzeile unter der Leiste, 20 Zeilen je Tabelle, Abschnittsmenü in der Leiste.
import { t } from './i18n.js';
import { fmt } from './app-core.js';
import { media } from './tokens.js';
import { glossHeads } from './app-gloss.js';

const phone = () => media('(max-width:640px)');

// X-6 / Y-2: lange Hinweise und Methodik-Absätze auf drei Zeilen, „mehr“ klappt auf. Gekürzt wird erst ab rund fünf Zeilen,
// damit kein Knopf nur eine Zeile spart. Nur reine Textblöcke (keine Blöcke, Tabellen oder Bedienelemente darin).
const NOTE_SEL = 'p.muted.small, p.small, p.note, p.fv-sub, p.pt-infl, div.note, div.fv-sub, div.sub, div.muted.small, .muted.small > p, #ops-status, #ops-col-head';
const NOTE_SKIP = '.answer,.toc,.hero,details:not([open]),table,.tile,.empty,.map-legend,.toolbar,.inline-form,.foot,.fv-lead,.view-answer,.data-origin,#notice,.lz-asked';
export function clampNotes(/** @type {HTMLElement} */ view) {
  if (!phone()) return;
  // Runde AI: erst alles lesen, dann schreiben, dann einmal messen. Vorher erzwang jeder Absatz ein eigenes Layout (bis 170 ms je Ansicht, CPU ×4).
  const look = /** @type {{ p: HTMLElement, tl: string, ok: boolean, old: boolean, lh: number }[]} */ ([]);
  for (const p of /** @type {NodeListOf<HTMLElement>} */ (view.querySelectorAll(NOTE_SEL))) {
    if (!p.offsetParent || p.closest(NOTE_SKIP)) continue;
    // AC-2: schon geprüft – nur neu, wenn sich der Text geändert hat (Statuszeile und Spot-Kopf füllen sich erst nach dem Rechnen; vorher blieben sie ungekürzt)
    const tl = String((p.textContent || '').length), old = !!p.dataset.cl;
    if (old && (p.dataset.cl === '0' || p.dataset.tl === tl || p.classList.contains('open'))) continue;
    const ok = !p.querySelector('p,div,ul,ol,table,button,input,select,textarea,details') && (old || !/flex|grid/.test(getComputedStyle(p).display));
    look.push({ p, tl, ok, old, lh: ok ? parseFloat(getComputedStyle(p).lineHeight) || 20 : 0 });
  }
  for (const x of look) {
    x.p.dataset.tl = x.tl; x.p.dataset.cl = x.ok ? '1' : '0';
    if (x.old && x.p.nextElementSibling?.classList.contains('clamp-more')) x.p.nextElementSibling.remove();
    x.p.classList.toggle('clamp', x.ok);
  }
  const fits = look.map(x => !x.ok || x.p.scrollHeight <= x.p.clientHeight + x.lh * 1.5);
  look.forEach((x, i) => {
    if (!x.ok) return;
    if (fits[i]) { x.p.classList.remove('clamp'); return; }
    const b = document.createElement('button'); b.type = 'button'; b.className = 'clamp-more'; b.textContent = t('ux.more'); b.setAttribute('aria-expanded', 'false'); x.p.after(b);
  });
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
  // Runde AI: Maße aller Tabellen zuerst lesen, danach schreiben (ein Layout statt eines je Tabelle)
  const all = [];
  for (const w of /** @type {NodeListOf<HTMLElement>} */ (view.querySelectorAll('.tbl'))) {
    const tb = /** @type {HTMLTableElement|null} */ (w.querySelector(':scope > table')); if (!tb) continue;
    const rows = [...(tb.tBodies[0]?.rows || [])].filter(r => !r.querySelector('td.empty')), vis = !!w.offsetParent;
    // Karten: Spaltenüberschriften an die Zellen schreiben (bei jedem Zeichnen neu, Sortieren und Filtern ersetzen den Tabellenkörper)
    const stack = on && vis && (w.classList.contains('stack') || stackable(tb, w, rows)), heads = stack ? [...(tb.tHead?.rows[0]?.cells || [])] : [];
    all.push({ w, tb, rows, stack, heads, hidden: heads.map(h => getComputedStyle(h).display === 'none'),
      // AA-1: am Rechner Tabellen, die in die Breite passen, ohne eigenen Scrollkasten (kein Scrollen im Scrollen); die Kopfzeile bleibt unter der Leiste stehen
      fit: !on && vis ? tb.scrollWidth <= w.clientWidth + 2 : null,
      long: rows.length > max && (rows.length > (on ? 30 : 60) || !pagerNear(w)) && vis }); // mit eigenem „weitere zeigen“ erst ab 30 (Rechner 60) Zeilen
  }
  for (const { w, tb, rows, stack, heads, hidden, fit, long } of all) {
    if (fit != null) w.classList.toggle('pg', fit);
    if (stack) {
      w.classList.add('stack'); w.classList.toggle('st2', (tb.tHead?.rows[0]?.cells.length || 0) === 2);
      const labels = heads.map(cellText);
      for (const r of rows) [...r.cells].forEach((c, i) => { if (labels[i] && c.dataset.label !== labels[i]) c.dataset.label = labels[i]; c.classList.toggle('st-x', !!hidden[i]); c.classList.toggle('st-l2', labels[i].length > 17); });
    }
    // Zeilen kürzen
    let btn = /** @type {HTMLButtonElement|null} */ (w.nextElementSibling?.classList.contains('tbl-cut') ? w.nextElementSibling : null);
    if (!long) { if (btn) { btn.remove(); w.classList.remove('cut'); } continue; }
    if (!btn) { btn = document.createElement('button'); btn.type = 'button'; btn.className = 'tbl-cut'; w.after(btn); if (w.dataset.open !== '1') w.classList.add('cut'); }
    const open = !w.classList.contains('cut'), txt = open ? t('ux.rowsLess') : t('ux.rowsAll', { n: fmt(rows.length) });
    if (btn.textContent !== txt) btn.textContent = txt;
    btn.setAttribute('aria-expanded', String(open));
  }
}
export function pass(/** @type {HTMLElement} */ view) { bindHandy(); clampNotes(view); tidyTables(view); secMenu(view); opsFold(view); fewCols(view); secFold(view); glossHeads(view); keyboards(view); } // AK-1: Fachbegriffe, AL-2: Tastatur

/* AL-2: passende Tastatur am Handy. Zahlenfelder ohne inputmode bekommen das Ziffernfeld (mit Komma, wenn der Schritt Nachkommastellen hat;
   Felder, die negative Werte erlauben, behalten die volle Tastatur, weil dem Ziffernfeld das Minus fehlt). Suchfelder bekommen die Taste
   „Suchen“, keine Großschreibung und keine Autokorrektur (Orts- und Anbieternamen); bei Fingerbedienung schließt „Suchen“ die Tastatur,
   gefiltert wird ohnehin beim Tippen. Auswahlfelder mit Liste (.combo) und die Haltestellensuche regeln Enter selbst. */
export function keyboards(/** @type {ParentNode} */ root) {
  for (const i of /** @type {NodeListOf<HTMLInputElement>} */ (root.querySelectorAll('input[type=number]:not([inputmode])'))) {
    const st = i.getAttribute('step'), mn = i.getAttribute('min');
    if (mn !== null && Number(mn) < 0) continue;
    i.inputMode = st && (st === 'any' || !Number.isInteger(Number(st))) ? 'decimal' : 'numeric';
  }
  for (const i of /** @type {NodeListOf<HTMLInputElement>} */ (root.querySelectorAll('input[type=search]:not([enterkeyhint])'))) {
    i.enterKeyHint = 'search';
    for (const [k, v] of [['autocapitalize', 'off'], ['autocorrect', 'off'], ['spellcheck', 'false'], ['autocomplete', 'off']]) if (!i.hasAttribute(k)) i.setAttribute(k, v);
    if (!i.closest('.combo, form') && i.id !== 'pt-find') i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && media('(pointer:coarse)')) i.blur(); });
  }
}

// AD-1: lange Ansichten am Telefon (ab vier Abschnitten in der Sprungleiste): der erste Abschnitt offen, die übrigen nur mit Titel und einer
// Zeile Beschreibung; Tipp auf den Kopf öffnet und schließt. Gemerkt je Ansicht (localStorage mp-fold). Der Inhalt bleibt im Dokument und wird
// weiter gezeichnet (unsichtbar, in voller Breite), damit Grafiken, Tabellen und Karten beim Öffnen stimmen; Sprungleiste, Springen (Strg K)
// und Verweise öffnen ihr Ziel. Disposition ausgenommen (Runde AC), Druck zeigt alles (Regeln nur für den Bildschirm).
const FOLD_SKIP = new Set(['view-ops']);
let foldMem = /** @type {Record<string, Record<string, number>>|null} */ (null);
const fmem = () => { if (!foldMem) { try { foldMem = JSON.parse(localStorage.getItem('mp-fold') || '{}') || {}; } catch { foldMem = {}; } } return /** @type {Record<string, Record<string, number>>} */ (foldMem); };
const fsave = () => { try { localStorage.setItem('mp-fold', JSON.stringify(fmem())); } catch { /* privat/voll */ } };
// Schlüssel ohne Gebietsnamen und Zahlen („Wochenbericht Stuttgart, KW 50“ → „wochenbericht kw“), damit er Gebiets- und Wochenwechsel übersteht
function foldKey(/** @type {Element} */ h) {
  const sc = /** @type {HTMLSelectElement|null} */ (document.getElementById('sel-scope')), name = sc && sc.selectedIndex >= 0 ? sc.options[sc.selectedIndex].text.split(' (')[0].trim() : '';
  let s = (h.textContent || '').replace(/\s+/g, ' '); if (name.length > 2) s = s.split(name).join(' ');
  return s.toLowerCase().replace(/[\d.,:;!?()[\]„“"'’–—\-·/&+]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48);
}
const foldPanels = (/** @type {HTMLElement} */ view) => { const toc = view.querySelector(':scope > .toc'); if (!toc) return []; const ps = /** @type {HTMLElement[]} */ ([]); for (const b of toc.querySelectorAll('[data-toc]')) { const p = document.getElementById(/** @type {HTMLElement} */ (b).dataset.toc || '')?.closest('.panel'); if (p instanceof HTMLElement && !ps.includes(p) && p.querySelector(':scope > .panel-head h2')) ps.push(p); } return ps; };
function secFold(/** @type {HTMLElement} */ view) {
  const ps = foldPanels(view), on = phone() && !FOLD_SKIP.has(view.id) && ps.length >= 4, toc = view.querySelector(':scope > .toc');
  for (const p of /** @type {NodeListOf<HTMLElement>} */ (view.querySelectorAll('.panel.secf'))) if (!on || !ps.includes(p)) { p.classList.remove('secf', 'shut'); p.querySelector(':scope > .panel-head > .secf-b')?.remove(); }
  let all = /** @type {HTMLButtonElement|null} */ (toc?.querySelector('.secf-all') || null);
  if (!on || !toc) { all?.remove(); return; }
  const m = fmem()[view.id] || {}, keep = /** @type {HTMLElement|null} */ (view.querySelector('[data-keep-open]')); let folded = false;
  ps.forEach((p, i) => {
    const head = /** @type {HTMLElement} */ (p.querySelector(':scope > .panel-head')), h = /** @type {HTMLElement} */ (head.querySelector('h2'));
    let b = /** @type {HTMLButtonElement|null} */ (head.querySelector(':scope > .secf-b'));
    const key = foldKey(h);
    if (!b) { // erstes Mal gesehen: gemerkter Zustand, sonst erster Abschnitt offen, Rest zu (danach bleibt der Zustand, bis man tippt)
      b = document.createElement('button'); b.type = 'button'; b.className = 'secf-b'; head.append(b);
      p.classList.add('secf'); p.classList.toggle('shut', !(keep && p.contains(keep)) && (key in m ? !m[key] : i > 0)); folded ||= p.classList.contains('shut');
    }
    p.dataset.fk = key;
    const open = !p.classList.contains('shut'), lab = (h.textContent || '').replace(/\s+/g, ' ').trim();
    if (b.getAttribute('aria-expanded') !== String(open)) b.setAttribute('aria-expanded', String(open));
    if (b.getAttribute('aria-label') !== lab) b.setAttribute('aria-label', lab);
  });
  // Sprung aus einer anderen Ansicht (a[data-jump]): Ziel bleibt offen; klappen Abschnitte darüber erst jetzt zu, wieder hinscrollen
  if (keep && ps.some(p => p.contains(keep))) { delete keep.dataset.keepOpen; if (folded) keep.scrollIntoView({ block: 'start' }); }
  if (!all) { all = document.createElement('button'); all.type = 'button'; all.className = 'chip secf-all'; const l = toc.querySelector('.toc-l'); if (l) l.after(all); else toc.prepend(all); }
  const txt = t(ps.some(p => p.classList.contains('shut')) ? 'ux.foldAll' : 'ux.foldNone');
  if (all.textContent !== txt) all.textContent = txt;
}
function setFold(/** @type {HTMLElement} */ p, /** @type {boolean} */ open) {
  p.classList.toggle('shut', !open); p.querySelector(':scope > .panel-head > .secf-b')?.setAttribute('aria-expanded', String(open));
  const v = p.closest('.view'); if (v && p.dataset.fk) { (fmem()[v.id] ||= {})[p.dataset.fk] = open ? 1 : 0; fsave(); }
}
// für Sprungleiste, Springen und Verweise: Abschnitt öffnen, bevor dorthin gescrollt wird
export function unfold(/** @type {Element|null} */ el) { const p = /** @type {HTMLElement|null} */ (el?.closest('.panel.secf.shut') || null); if (p) { setFold(p, true); const v = /** @type {HTMLElement|null} */ (p.closest('.view')); if (v) secFold(v); } }

// AC-1: Planungs-Auswahl der Disposition am Handy als eine Zeile wie der Filter („Voi · E-Scooter · Jetzt (Nachmittag) · Priorität mittel ⌄“),
// aufklappbar; der Plan rechnet bei jeder Änderung selbst neu. Vorher standen Auswahl, Regler und Knopf rund 400 px zwischen Antwort und Karte.
function opsFold(/** @type {HTMLElement} */ view) {
  const form = /** @type {HTMLElement|null} */ (view.querySelector(':scope > .panel > .ops-form')); if (!form) return;
  let b = /** @type {HTMLButtonElement|null} */ (form.previousElementSibling?.classList.contains('ops-fsum') ? form.previousElementSibling : null);
  if (!phone()) { if (b) { b.remove(); form.classList.remove('fold', 'open'); } return; }
  if (!b) {
    b = document.createElement('button'); b.type = 'button'; b.className = 'filters-sum ops-fsum'; b.setAttribute('aria-expanded', 'false');
    if (!form.id) form.id = 'ops-form-main'; b.setAttribute('aria-controls', form.id); form.before(b); form.classList.add('fold');
  }
  const sel = (/** @type {string} */ id) => { const s = /** @type {HTMLSelectElement|null} */ (view.querySelector(id)); return s && s.selectedIndex >= 0 ? s.options[s.selectedIndex].text.replace(/\s*\(\d[^)]*\)\s*$/, '').trim() : ''; };
  const prio = (form.querySelector('.ops-prio [role=status], .ops-prio output')?.textContent || '').replace(/\s*\(λ[^)]*\)/, '').trim();
  const txt = [sel('#ops-op'), sel('#ops-type'), sel('#ops-band'), prio].filter(Boolean).join(' · ');
  if (b.textContent !== txt) b.textContent = txt;
}
// AC-3: breite Zahlentabellen am Handy erst mit den Spalten, nach denen man handelt; „Alle n Spalten zeigen“ holt den Rest
// (Deploy-Spots: Rang und Lage, Bedarf, Bestand, Fehlmenge statt 11 Spalten, die seitlich weit über den Bildschirm ragten)
const FEW = /** @type {Record<string, number[]>} */ ({ 'ops-spots': [0, 5, 6, 7] });
function fewCols(/** @type {HTMLElement} */ view) {
  for (const [id, keep] of Object.entries(FEW)) {
    const tb = /** @type {HTMLTableElement|null} */ (view.querySelector(`#${id}`)), w = /** @type {HTMLElement|null} */ (tb?.closest('.tbl') || null); if (!tb || !w) continue;
    let b = /** @type {HTMLButtonElement|null} */ (w.previousElementSibling?.classList.contains('cols-b') ? w.previousElementSibling : null);
    const n = tb.tHead?.rows[0]?.cells.length || 0;
    if (!phone() || n <= keep.length) { b?.remove(); w.classList.remove('few'); continue; }
    if (!b) { b = document.createElement('button'); b.type = 'button'; b.className = 'tbl-cut cols-b'; w.before(b); if (w.dataset.cols !== '1') w.classList.add('few'); }
    for (const r of [...(tb.tHead?.rows || []), ...(tb.tBodies[0]?.rows || [])]) [...r.cells].forEach((c, i) => c.classList.toggle('cx', c.colSpan === 1 && !keep.includes(i)));
    const few = w.classList.contains('few'), txt = few ? t('ux.colsAll', { n: fmt(n) }) : t('ux.colsLess');
    if (b.textContent !== txt) b.textContent = txt;
    b.setAttribute('aria-expanded', String(!few));
  }
}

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
    // AD-1: Kopf eines Abschnitts (Knopf oder freie Fläche, nicht Verweise und Bedienelemente darin) klappt auf und zu; „Alle aufklappen“
    const fh = /** @type {HTMLElement|null} */ (tgt?.closest?.('.panel.secf > .panel-head') || null);
    if (fh && (tgt?.closest('button.secf-b') || !tgt?.closest('a,button,input,select,textarea,label,summary,abbr,[role=button],[tabindex]:not([tabindex="-1"])'))) {
      const p = /** @type {HTMLElement} */ (fh.parentElement); setFold(p, p.classList.contains('shut')); const v = /** @type {HTMLElement|null} */ (p.closest('.view')); if (v) secFold(v); return;
    }
    if (tgt?.closest?.('button.secf-all')) { const v = /** @type {HTMLElement|null} */ (tgt.closest('.view')); if (!v) return; const ps = foldPanels(v), open = ps.some(p => p.classList.contains('shut')); for (const p of ps) setFold(p, open); secFold(v); return; }
    if (tgt?.closest?.('#secm-b')) { secOpen(!!document.getElementById('secm-l')?.hidden); return; } // AA-3: Abschnittsmenü
    const sb = /** @type {HTMLElement|null} */ (tgt?.closest?.('#secm-l [data-sec]'));
    if (sb) { secOpen(false); const box = document.getElementById(sb.dataset.sec || ''); if (box) { box.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); const h = box.matches('h2') ? box : box.querySelector('h2'); if (h instanceof HTMLElement) { h.tabIndex = -1; h.focus({ preventScroll: true }); } } return; }
    if (!tgt?.closest?.('#secm')) secOpen(false);
    const nl = tgt?.closest?.('#nav a, #seg a'); // Z-1: Tipp auf den Bereich (B8, Nacht 3: auch den Reiter), in dessen Ansicht man schon ist, führt nach oben
    if (nl && nl.getAttribute('href') === location.hash && scrollY > 0) { e.preventDefault(); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return; }
    const b = tgt?.closest?.('button.clamp-more'), p = b?.previousElementSibling; // „mehr“ / „weniger“ unter gekürzten Hinweisen
    if (b && p?.classList.contains('clamp')) { const open = p.classList.toggle('open'); b.setAttribute('aria-expanded', String(open)); b.textContent = t(open ? 'ux.less' : 'ux.more'); return; }
    const fs = /** @type {HTMLElement|null} */ (tgt?.closest?.('button.ops-fsum')), ff = fs?.nextElementSibling; // AC-1: Planungs-Auswahl auf/zu
    if (fs && ff) { const open = ff.classList.toggle('open'); fs.setAttribute('aria-expanded', String(open)); return; }
    const cb = /** @type {HTMLElement|null} */ (tgt?.closest?.('button.cols-b')), cw = /** @type {HTMLElement|null} */ (cb?.nextElementSibling); // AC-3: alle Spalten / weniger
    if (cb && cw?.classList.contains('tbl')) { const few = cw.classList.toggle('few'); cw.dataset.cols = few ? '0' : '1'; const v = /** @type {HTMLElement|null} */ (cw.closest('.view')); if (v) fewCols(v); return; }
    const c = tgt?.closest?.('button.tbl-cut'), w = /** @type {HTMLElement|null} */ (c?.previousElementSibling); // alle Zeilen / weniger
    if (!c || !w?.classList.contains('tbl')) return;
    const cut = w.classList.toggle('cut'); w.dataset.open = cut ? '0' : '1';
    const n = [...(w.querySelector('table')?.tBodies[0]?.rows || [])].filter(r => !r.querySelector('td.empty')).length;
    c.textContent = cut ? t('ux.rowsAll', { n: fmt(n) }) : t('ux.rowsLess'); c.setAttribute('aria-expanded', String(!cut));
    if (cut) w.scrollIntoView({ block: 'nearest' });
  });
  matchMedia('(max-width:640px)').addEventListener('change', () => { const v = /** @type {HTMLElement|null} */ (document.querySelector('.view.active')); if (v) pass(v); }); // gedreht oder Fenster verbreitert
  document.addEventListener('input', (e) => { const v = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target)?.closest?.('#view-ops')); if (v && phone()) opsFold(v); }); // AC-1: Zeile folgt der Auswahl
  document.addEventListener('keydown', (e) => { // AA-3: Abschnittsmenü mit Pfeiltasten, Esc schließt und gibt den Fokus an den Knopf zurück
    const l = document.getElementById('secm-l'); if (!l || l.hidden) return;
    if (e.key === 'Escape') { secOpen(false); document.getElementById('secm-b')?.focus({ preventScroll: true }); return; }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const bs = [...l.querySelectorAll('button')], i = bs.indexOf(/** @type {HTMLButtonElement} */ (document.activeElement)); if (i < 0) return;
    e.preventDefault(); bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length].focus({ preventScroll: true });
  });
}
