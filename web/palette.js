// AA-4 (14.12.2026): Springen – Suche über Ansichten, Abschnitte aller Ansichten, Gebiete und Aktionen. Öffnet mit Strg K / ⌘ K, „/“ oder
// dem Knopf „Springen“ in der Leiste; app.js lädt dieses Modul erst beim ersten Öffnen. Tastatur: Pfeile wählen, Enter öffnet, Esc schließt.
// 27.12.2026: mit Eingabe auch Abschnitte anderer Ansichten samt Alltagswörtern (web/search-index.js), Sprung über web/search-jump.js.
import { t, ensureI18n, lang, has } from './i18n.js';
import { $, esc, isClient } from './app-core.js';
import { GROUPS_DEF, CLIENT_HIDDEN, currentView } from './app-router.js';
import { recentScopes } from './app.js';
import { best, match, queryWords, searchSections } from './search-index.js';
import { jumpTo } from './search-jump.js';

const norm = (/** @type {string} */ s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
/** Treffergüte: Wortanfang vor Teilstück, kürzere Namen vor längeren; 0 = kein Treffer */
function score(/** @type {string} */ hay, /** @type {string} */ q) {
  if (!q) return 1;
  const h = norm(hay), parts = q.split(' ').filter(Boolean); let s = 0;
  for (const p of parts) { const i = h.indexOf(p); if (i < 0) return 0; s += (i === 0 ? 4 : h[i - 1] === ' ' ? 3 : 1); }
  return s + 1 / (1 + h.length / 40);
}

/** @typedef {{ kind: 'view'|'sec'|'place'|'act', label: string, hint: string, run: () => void, id?: string }} Item */
function items(/** @type {string} */ raw) {
  const q = norm(raw), words = queryWords(raw), out = /** @type {(Item & {s:number})[]} */ ([]);
  // ohne Eingabe: zuerst die Abschnitte dieser Seite, dann die Ansichten des eigenen Bereichs, dann die übrigen
  const groups = GROUPS_DEF(), mine = groups.find(g => g.segs.some(([v]) => v === currentView))?.id;
  const views = /** @type {(Item & { s: number, hits: number, score: number })[]} */ ([]), where = /** @type {Record<string, string>} */ ({});
  for (const g of groups) for (const [v, l] of g.segs) {
    if (isClient() && CLIENT_HIDDEN.has(v)) continue;
    where[v] = `${g.label} › ${l}`;
    const m = q ? match(words, { label: l, extra: has(`pal.v.${v}`) ? t(`pal.v.${v}`) : '', context: `${g.label} ${v}` }) : { hits: 0, score: v === currentView ? 0 : g.id === mine ? 2 : 1 };
    views.push({ kind: 'view', id: v, label: where[v], hint: v === currentView ? t('pal.here') : '', run: () => { location.hash = `#${v}`; }, ...m, s: m.score });
  }
  out.push(...(q ? best(words, views).map(r => /** @type {typeof views[number]} */ (r)) : views));
  if (q.length >= 3) { // Abschnitte aller Ansichten
    for (const h of searchSections(raw)) {
      if (!where[h.view]) continue;
      out.push({ kind: 'sec', id: `${h.view}/${h.key}`, label: h.label, hint: where[h.view], s: h.score + (h.view === currentView ? 0.3 : 0), run: () => jumpTo(h.view, h.key, h.label) });
    }
  } else for (const b of document.querySelectorAll(`#view-${currentView} > .toc [data-toc]`)) {
    const l = b.textContent || '', s = score(l, q); // AD-1: wie ein Tipp auf die Sprungleiste (öffnet am Telefon den zugeklappten Abschnitt)
    if (s) out.push({ kind: 'sec', label: l, hint: t('pal.sections'), run: () => { /** @type {HTMLElement} */ (b).click(); }, s: s + (q ? 0.2 : 2) });
  }
  const sel = /** @type {HTMLSelectElement|null} */ ($('#sel-scope'));
  const pick = (/** @type {string} */ value) => () => { if (!sel) return; sel.value = value; sel.dispatchEvent(new Event('change', { bubbles: true })); };
  // AE-2: ohne Eingabe die zuletzt gewählten Gebiete (wie oben in der Gebietsliste)
  if (sel && !q) for (const v of recentScopes().slice(0, 5)) {
    const o = [...sel.options].find(x => x.value === v && !x.disabled); if (!o || o.selected) continue;
    out.push({ kind: 'place', label: o.text, hint: t('pal.recent'), run: pick(o.value), s: 2.5 });
  }
  if (sel && q.length >= 2) {
    let n = 0;
    for (const o of sel.options) {
      const s = score(o.text, q); if (!s) continue;
      const name = ` ${norm(o.text)} `, whole = q.split(' ').every(w => name.includes(` ${w} `)); // „Ulm“ ganz getippt: vor Abschnitten
      out.push({ kind: 'place', label: o.text, hint: t('pal.place'), s: s + (whole ? 4.1 : 0.1), run: pick(o.value) });
      if (++n >= 40) break;
    }
  }
  const act = (/** @type {string} */ label, /** @type {string} */ extra, /** @type {HTMLElement} */ b) => {
    const m = q ? match(words, { label, extra }) : { hits: 0, score: 0.8 };
    if (!q || m.hits === words.length) out.push({ kind: 'act', label, hint: t('pal.action'), run: () => b.click(), s: m.score - 0.2 });
  };
  for (const [id, key] of [['btn-theme', 'pal.theme'], ['btn-share', 'pal.share'], ['btn-live', 'pal.live'], ['btn-client', 'pal.client']]) {
    const b = /** @type {HTMLElement|null} */ (document.getElementById(id)); if (b && !b.hidden && !b.closest('[hidden]')) act(t(key), '', b);
  }
  const news = document.getElementById('btn-news'); if (news && q) act(t('html.news'), 'Neuerungen Änderungen changelog news', news);
  const other = lang() === 'de' ? 'en' : 'de', lb = /** @type {HTMLElement|null} */ (document.querySelector(`#lang-switch [data-lang="${other}"]`));
  if (lb) act(t('pal.lang'), 'english deutsch language sprache', lb);
  out.sort((a, b) => b.s - a.s);
  return out.slice(0, 20);
}

let box = /** @type {HTMLElement|null} */ (null), back = /** @type {HTMLElement|null} */ (null), list = /** @type {Item[]} */ ([]), sel = 0;
function draw() {
  if (!box) return;
  const q = /** @type {HTMLInputElement} */ (box.querySelector('#pal-q')).value;
  list = items(q); sel = Math.min(sel, Math.max(0, list.length - 1));
  const ul = /** @type {HTMLElement} */ (box.querySelector('#pal-list'));
  ul.innerHTML = list.length ? list.map((it, i) => `<li role="option" id="pal-o-${i}" data-i="${i}" class="pal-${it.kind}" data-s="${esc(it.id || '')}" aria-selected="${i === sel}"><span class="pal-l">${esc(it.label)}</span>${it.hint ? `<span class="pal-h">${esc(it.hint)}</span>` : ''}</li>`).join('') : `<li class="pal-none" role="presentation">${esc(t('pal.none'))}</li>`;
  /** @type {HTMLElement} */ (box.querySelector('#pal-q')).setAttribute('aria-activedescendant', list.length ? `pal-o-${sel}` : '');
  ul.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
}
function close(/** @type {boolean} */ restore = true) {
  if (!box) return; box.remove(); box = null;
  if (restore) back?.focus?.({ preventScroll: true }); // Fokus zurück, ohne die Seite zu verschieben
}
function run(/** @type {number} */ i) { const it = list[i]; if (!it) return; close(it.kind !== 'sec'); it.run(); }

export async function openPalette() {
  if (box) { /** @type {HTMLElement} */ (box.querySelector('#pal-q')).focus({ preventScroll: true }); return; }
  await ensureI18n(['pal']);
  back = /** @type {HTMLElement|null} */ (document.activeElement); sel = 0;
  box = document.createElement('div'); box.id = 'pal'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', t('pal.title'));
  box.innerHTML = `<div class="pal-box"><input id="pal-q" type="search" role="combobox" aria-expanded="true" aria-controls="pal-list" aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="${esc(t('pal.ph'))}" aria-label="${esc(t('pal.title'))}"><ul id="pal-list" role="listbox" aria-label="${esc(t('pal.title'))}"></ul><p class="pal-foot">${esc(t('pal.foot'))}</p></div>`;
  document.body.appendChild(box);
  const q = /** @type {HTMLInputElement} */ (box.querySelector('#pal-q'));
  q.addEventListener('input', () => { sel = 0; draw(); });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (list.length) { sel = (sel + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length; draw(); } }
    else if (e.key === 'Enter') { e.preventDefault(); run(sel); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Tab') e.preventDefault(); // Fokus bleibt im Dialog
  });
  box.addEventListener('mousedown', (e) => { if (e.target === box) { e.preventDefault(); close(); } });
  box.addEventListener('click', (e) => { const li = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (e.target).closest('[data-i]')); if (li) run(+(li.dataset.i || 0)); });
  draw(); q.focus({ preventScroll: true });
}
