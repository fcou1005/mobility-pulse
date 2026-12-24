// @ts-check
// „Was ist neu“ (24.12.2026, I4): die Änderungen der letzten Wochen in Klartext, als Blatt
import { t, ensureI18n } from './i18n.js';

const ITEMS = ['holidays', 'ops', 'city', 'maps', 'laden', 'app', 'oepnv'];
export async function openNews() {
  await ensureI18n(['news']);
  let d = /** @type {HTMLDialogElement|null} */ (document.querySelector('#news-dlg'));
  if (!d) {
    d = document.createElement('dialog'); d.id = 'news-dlg'; d.setAttribute('aria-labelledby', 'news-h'); document.body.append(d);
    d.addEventListener('click', (e) => { if (e.target === d || /** @type {HTMLElement} */ (e.target).closest('[data-close]')) d?.close(); });
  }
  d.innerHTML = `<h2 id="news-h">${t('news.title')}</h2><ul>${ITEMS.map(k => `<li>${t(`news.${k}`)}</li>`).join('')}</ul><p><button type="button" data-close>${t('news.close')}</button></p>`;
  /** @type {HTMLDetailsElement|null} */ (document.querySelector('#tools-m'))?.removeAttribute('open');
  if (!d.open) d.showModal();
}
