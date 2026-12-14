// AA-4 (14.12.2026): Springen – Suche über Ansichten, Abschnitte der Seite, Gebiete und Aktionen. Öffnet mit Strg K / ⌘ K, „/“ oder dem
// Knopf „Springen“ in der Leiste; app.js lädt dieses Modul erst beim ersten Öffnen. Tastatur: Pfeile wählen, Enter öffnet, Esc schließt.
import { t, ensureI18n, lang } from './i18n.js';
import { $, esc, isClient } from './app-core.js';
import { GROUPS_DEF, CLIENT_HIDDEN, currentView } from './app-router.js';
import { recentScopes } from './app.js';

const norm = (/** @type {string} */ s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, ' ').trim();
/** Treffergüte: Wortanfang vor Teilstück, kürzere Namen vor längeren; 0 = kein Treffer */
function score(/** @type {string} */ hay, /** @type {string} */ q) {
  if (!q) return 1;
  const h = norm(hay), parts = q.split(' ').filter(Boolean); let s = 0;
  for (const p of parts) { const i = h.indexOf(p); if (i < 0) return 0; s += (i === 0 ? 4 : h[i - 1] === ' ' ? 3 : 1); }
  return s + 1 / (1 + h.length / 40);
}

/** @typedef {{ kind: 'view'|'sec'|'place'|'act', label: string, hint: string, run: () => void }} Item */
function items(/** @type {string} */ raw) {
  const q = norm(raw), out = /** @type {(Item & {s:number})[]} */ ([]);
  const add = (/** @type {Item} */ it, /** @type {string} */ hay, bonus = 0) => { const s = score(hay, q); if (s) out.push({ ...it, s: s + bonus }); };
  // ohne Eingabe: zuerst die Abschnitte dieser Seite, dann die Ansichten des eigenen Bereichs, dann die übrigen
  const groups = GROUPS_DEF(), mine = groups.find(g => g.segs.some(([v]) => v === currentView))?.id;
  for (const g of groups) for (const [v, l] of g.segs) {
    if (isClient() && CLIENT_HIDDEN.has(v)) continue;
    add({ kind: 'view', label: `${g.label} › ${l}`, hint: v === currentView ? t('pal.here') : '', run: () => { location.hash = `#${v}`; } }, `${l} ${g.label} ${v}`, q ? 0 : (v === currentView ? -1 : g.id === mine ? 1 : 0));
  }
  for (const b of document.querySelectorAll(`#view-${currentView} > .toc [data-toc]`)) {
    const l = b.textContent || ''; // AD-1: wie ein Tipp auf die Sprungleiste (öffnet am Telefon den zugeklappten Abschnitt)
    add({ kind: 'sec', label: l, hint: t('pal.sections'), run: () => { /** @type {HTMLElement} */ (b).click(); } }, l, q ? 0.2 : 2);
  }
  const sel = /** @type {HTMLSelectElement|null} */ ($('#sel-scope'));
  // AE-2: ohne Eingabe die zuletzt gewählten Gebiete (wie oben in der Gebietsliste)
  if (sel && !q) for (const v of recentScopes().slice(0, 5)) {
    const o = [...sel.options].find(x => x.value === v && !x.disabled); if (!o || o.selected) continue;
    add({ kind: 'place', label: o.text, hint: t('pal.recent'), run: () => { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); } }, o.text, 1.5);
  }
  if (sel && q.length >= 2) {
    let n = 0;
    for (const o of sel.options) {
      const s = score(o.text, q); if (!s) continue;
      out.push({ kind: 'place', label: o.text, hint: t('pal.place'), s: s + 0.1, run: () => { sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); } });
      if (++n >= 40) break;
    }
  }
  const act = (/** @type {string} */ id, /** @type {string} */ label) => { const b = /** @type {HTMLElement|null} */ (document.getElementById(id)); if (b && !b.hidden && !b.closest('[hidden]')) add({ kind: 'act', label, hint: t('pal.action'), run: () => b?.click() }, label, -0.2); };
  act('btn-theme', t('pal.theme')); act('btn-share', t('pal.share')); act('btn-live', t('pal.live')); act('btn-client', t('pal.client'));
  const other = lang() === 'de' ? 'en' : 'de', lb = document.querySelector(`#lang-switch [data-lang="${other}"]`);
  if (lb) add({ kind: 'act', label: t('pal.lang'), hint: t('pal.action'), run: () => /** @type {HTMLElement} */ (lb).click() }, `${t('pal.lang')} english deutsch language sprache`, -0.2);
  out.sort((a, b) => b.s - a.s);
  return out.slice(0, 12);
}

let box = /** @type {HTMLElement|null} */ (null), back = /** @type {HTMLElement|null} */ (null), list = /** @type {Item[]} */ ([]), sel = 0;
function draw() {
  if (!box) return;
  const q = /** @type {HTMLInputElement} */ (box.querySelector('#pal-q')).value;
  list = items(q); sel = Math.min(sel, Math.max(0, list.length - 1));
  const ul = /** @type {HTMLElement} */ (box.querySelector('#pal-list'));
  ul.innerHTML = list.length ? list.map((it, i) => `<li role="option" id="pal-o-${i}" data-i="${i}" class="pal-${it.kind}" aria-selected="${i === sel}"><span class="pal-l">${esc(it.label)}</span>${it.hint ? `<span class="pal-h">${esc(it.hint)}</span>` : ''}</li>`).join('') : `<li class="pal-none" role="presentation">${esc(t('pal.none'))}</li>`;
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
