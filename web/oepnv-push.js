// @ts-check
// Mobility Pulse — Push zu „Meine Verbindungen“ einrichten (N-12, 24.12.2026), nur mit ?push=1 (Betreiber der Seite): das Thema entsteht
// zufällig im Browser, der Wert für das Secret NTFY_MEINE wird kopiert. Die Seite selbst sendet nichts.
import { pushSecret, PUSH } from './pulse-oepnv-push.js';
import { t } from './i18n.js';

const KEY = 'pt-push-thema', ABC = 'abcdefghijkmnpqrstuvwxyz23456789';
const SECRET_URL = 'https://github.com/fcou1005/mobility-pulse/settings/secrets/actions/new';
let memory = ''; // Speicher gesperrt: Thema gilt für diese Seite

/** gemerktes oder neues Thema */
export function topic() {
  try { const s = localStorage.getItem(KEY); if (s && PUSH.topic.test(s)) return s; } catch { /* gesperrt */ }
  const s = memory || `mp-${[...crypto.getRandomValues(new Uint8Array(20))].map(b => ABC[b % ABC.length]).join('')}`; memory = s;
  try { localStorage.setItem(KEY, s); } catch { /* gesperrt */ }
  return s;
}

/** Kasten unter der Liste @param {any} ctx @param {any[]} list */
export function pushHtml(ctx, list) {
  const th = topic(), btn = (/** @type {string} */ value, /** @type {string} */ label) => `<button type="button" class="chip" data-pt-copy="${ctx.esc(value)}">${label}</button>`;
  return `<details class="pt-push small"><summary>${t('pt.pushSum')}</summary><p>${t('pt.pushIntro')}</p><ol>
    <li>${t('pt.pushStep1')} ${btn(pushSecret(list, th), t('pt.pushCopy'))}</li>
    <li>${t('pt.pushStep2')} <code>NTFY_MEINE</code> <a href="${SECRET_URL}" target="_blank" rel="noopener">${t('pt.pushSecretLink')}</a></li>
    <li>${t('pt.pushStep3')} <code>${ctx.esc(th)}</code> ${btn(th, t('pt.pushCopyTopic'))}</li>
  </ol><p class="muted">${t('pt.pushAfter')}</p><p class="pt-push-said" role="status"></p></details>`;
}

/** Kopieren; ohne Zwischenablage den Text zum Markieren zeigen @param {HTMLElement} b */
export async function copy(b) {
  const box = b.closest('details'), said = /** @type {HTMLElement|null} */ (box?.querySelector('.pt-push-said')); if (!said) return;
  const value = b.dataset.ptCopy || '';
  try { await navigator.clipboard.writeText(value); said.textContent = t('pt.pushCopied'); } catch {
    said.textContent = t('pt.pushManual');
    const ta = document.createElement('textarea'); ta.readOnly = true; ta.value = value; ta.rows = 3; ta.style.width = '100%'; said.appendChild(ta); ta.select();
  }
}
