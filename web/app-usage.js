// Dashboard: Nutzung & Bewegung, Umsatz & Kennzahlen (S3.9: aus web/app.js geschnitten, Einstieg bleibt web/app.js).
import * as R from './pulse-report.js';
import { t } from './i18n.js';
import { $, QS, fmt, state } from './app-core.js';
import { cached } from './app-load.js';
import { mod } from './app-router.js';
import { BERLIN_DAY } from './app-signals.js';
import { hourOf } from './app-calib.js';

// ---------- Nutzung & Bewegung ----------
state.usage = { index: null, day: /^\d{4}-\d{2}-\d{2}$/.test(QS.get('day') || '') ? QS.get('day') : null, docs: {}, cells: {}, idle: null, idleLong: null, quota: null, pricing: null, zonesIndex: null, zones: {}, reliability: null, consistency: null, weather: {} };
// Alle Lader über den Promise-Cache: parallele Aufrufer teilen sich einen Download, fehlende Dateien werden nicht je Aufruf neu angefragt
export async function loadUsageIndex() { if (!state.usage.index) { const r = await cached('events/index.json', 25000); state.usage.index = r.json || { days: [], cellDays: [] }; } return state.usage.index; }
export async function loadEvents(day) { if (!(day in state.usage.docs)) { const r = await cached(`events/${day}.json`, 60000); state.usage.docs[day] = r.json || null; } return state.usage.docs[day]; }
// S3.8: Ereignisse eines Tages nur für ein Land (events/<Tag>/<Land>.json, Kopf wie die Tagesdatei); fehlt die Teilung (älterer Datenstand), die ganze Datei
export async function loadEventsState(day, st) { const c = (state.usage.docsSt ??= {}), k = `${day}/${st}`; if (!(k in c)) { const r = await cached(`events/${day}/${st}.json`, 60000); c[k] = r.json || await loadEvents(day); } return c[k]; }
export async function loadCells(day, st) { const k = `${day}/${st}`; if (!(k in state.usage.cells)) { const r = await cached(`cells/${day}/${st}.json`, 60000); state.usage.cells[k] = r.json || null; } return state.usage.cells[k]; }
export async function loadOnce(name, file, timeout = 60000) { if (state.usage[name] === undefined || state.usage[name] === null) { const r = await cached(file, timeout); state.usage[name] = r.json || null; } return state.usage[name]; }
export const scopeState = () => state.latest?.municipalities?.[state.scope]?.state || null;
export const groupInScope = (k) => { const [ags, op, ty] = k.split('|'); if (ags === 'DE') return false; if (state.scope !== 'DE' && ags !== state.scope) return false; if (state.operator !== 'all' && op !== state.operator) return false; if (state.type !== 'all' && ty !== state.type) return false; return true; };
export const sum = (a) => a.reduce((x, y) => x + y, 0);
export const durText = (ms) => ms == null || !Number.isFinite(ms) ? '—' : ms < 3600e3 ? t('app.min', { v0: fmt(ms / 60e3) }) : t('app.h', { v0: fmt(ms / 3600e3, 1) });

// Vorauswahl Nutzung (und Umsatz der Disposition): letzter voller Messtag (≥ R.FULL_DAY_HOURS Stunden mit ≥ R.FULL_HOUR_MIN Min. Beobachtung,
// wie Bericht und Tagesgang-Profil), sonst der letzte abgeschlossene Tag. Der laufende Tag (Tag des jüngsten Sammler-Laufs) bleibt wählbar.
export const runningDay = (days) => { const d = days[days.length - 1]; return d && state.latest?.at && BERLIN_DAY.format(state.latest.at) === d ? d : null; };
export const partialHour = () => String(hourOf(state.latest.at)).padStart(2, '0'); // Ereignisse des laufenden Tages reichen bis zum Beginn dieser Stunde
export const MODE_KEY = 'mp-calib-mode';
export function calibMode() { try { return localStorage.getItem(MODE_KEY) === 'mess' ? 'mess' : 'kal'; } catch { return 'kal'; } }
export function setCalibMode(m) { try { localStorage.setItem(MODE_KEY, m === 'mess' ? 'mess' : 'kal'); } catch { /* privates Fenster: Standard „kalibriert“ */ } }
// V-1 (21.12.2026): Ansichten „Nutzung & Bewegung“ und „Umsatz & Kennzahlen“ liegen in web/usage-view.js und werden erst beim Öffnen geladen
// (mit pulse-calib und den großen Teilen von pulse-report). Hier bleiben Lader und kleine Helfer, die Karte, Signale und Quellen brauchen.
export const renderUsage = (...a) => mod('us').then(m => m.renderUsage(...a));
export const renderUsageChart = (...a) => mod('us').then(m => m.renderUsageChart(...a));
export const renderEcon = (...a) => mod('us').then(m => m.renderEcon(...a));
export const econFor = (...a) => mod('us').then(m => m.econFor(...a));
