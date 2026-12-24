// Push für „Meine Verbindungen“ (N-12, 24.12.2026): Secret-Wert, Auslöser (Verspätung, Ausfall), Text, Versand ohne Doppel
import * as PU from '../lib/pulse-oepnv-push.js';
let ok = 0, bad = 0;
const assert = (c, m) => { if (!c) { bad++; console.error('FEHLER:', m); } else { ok++; console.log('ok:', m); } };
const now = Date.UTC(2026, 11, 21, 6, 10); // Montag 07:10 in Berlin
const list = [{ ags: '08111000', station: 'Hbf', linie: 'S1', art: 'sbahn', hhmm: '07:40' }, { ags: '08111000', station: 'Hbf', linie: 'S2', art: 'sbahn', hhmm: '18:00' }];
const topic = 'mp-abcdef123456';

const secret = PU.pushSecret(list, topic), P = PU.parseSecret(secret);
assert(P.topic === topic && P.list.length === 2 && P.list[0].station === 'Hbf' && P.list[0].hhmm === '07:40', 'Secret-Wert: hin und zurück');
assert(PU.parseSecret('') === null && PU.parseSecret('kaputt') === null && PU.parseSecret(JSON.stringify({ thema: 'kurz', v: [] })) === null && PU.parseSecret(PU.pushSecret(list, 'mp-a/../b123456')) === null, 'unbrauchbarer Wert oder Themenname → null');

// Live-Datei: eine S1 um 07:40 (geplant), 9 Minuten später; eine S1 um 07:50 pünktlich
const trip = (linie, planMin, delayS, ziel = 'Ziel') => [linie, 'sbahn', delayS, [48.7, 9.1, planMin * 60 + (delayS || 0), 48.8, 9.2, planMin * 60 + (delayS || 0) + 600], null, ziel, [0, 1], 'echtzeit'];
const live = (trips, extra = {}) => ({ at: now, names: ['Hbf', 'Ende'], trips, ...extra });
const A = PU.alerts(list, () => live([trip('S1', 30, 540), trip('S1', 40, 0)]), now);
assert(A.length === 1 && A[0].kind === 'spaet' && A[0].delayMin === 9 && /S1/.test(A[0].title) && /07:40/.test(A[0].body) && /07:49/.test(A[0].body), `verspätete Abfahrt: gemeldet mit geplanter und neuer Zeit (${JSON.stringify(A)})`);
assert(PU.alerts(list, () => live([trip('S1', 30, 180)]), now).length === 0, 'unter 5 Minuten: keine Meldung');
assert(PU.alerts(list, () => live([trip('S1', 30, 540)]), now - 30 * 60e3).length === 0, 'mehr als 45 Minuten vorher: noch keine Meldung');
assert(PU.alerts(list, () => ({ ...live([trip('S1', 30, 540)]), at: now - 25 * 60e3 }), now).length === 0, 'veraltete Live-Datei: keine Meldung');

// Ausfall: die gemerkte Abfahrt fehlt, die Linie hat Ausfälle, die Station ist in den Daten
const gone = live([trip('S3', 30, 0)], { ausfall: { lines: [['S1', 'sbahn', 2, 0]] } });
const C = PU.alerts(list, () => gone, now);
assert(C.length === 1 && C[0].kind === 'ausfall' && /07:40/.test(C[0].body), `mögliche Ausfälle der Linie (${JSON.stringify(C)})`);
assert(PU.alerts(list, () => live([trip('S3', 30, 0)]), now).length === 0, 'fehlt nur die Abfahrt, ohne gemeldeten Ausfall: keine Meldung');

// Kennung je Verbindung und Tag, erneut erst bei deutlich mehr Verspätung
const id1 = A[0].id, A2 = PU.alerts(list, () => live([trip('S1', 30, 660)]), now), A3 = PU.alerts(list, () => live([trip('S1', 30, 1200)]), now);
assert(A2[0].id === id1 && A3[0].id !== id1 && !/Hbf|S1|07/.test(id1), `Kennung ohne Klartext, neu erst ab 10 Minuten mehr (${id1} ${A3[0].id})`);

// Versand: ein POST je Meldung, schon gesendete (im Thema oder im Zustand) nicht noch einmal
{
  const http = await import('node:http'), { mkdtemp, writeFile, mkdir, rm } = await import('node:fs/promises'), os = await import('node:os'), path = await import('node:path');
  const posts = /** @type {any[]} */ ([]); let cached = '';
  const srv = http.createServer((req, res) => {
    if (req.method === 'GET') { res.end(cached); return; }
    let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => { posts.push({ url: req.url, title: req.headers.title, tags: req.headers.tags, body }); res.end('{}'); });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', () => r(null)));
  const base = `http://127.0.0.1:${/** @type {any} */ (srv.address()).port}/`, dir = await mkdtemp(path.join(os.tmpdir(), 'push-'));
  await mkdir(path.join(dir, 'live'), { recursive: true });
  await writeFile(path.join(dir, 'live', '08111000.json'), JSON.stringify(live([trip('S1', 30, 540)])));
  const { pushMeine } = await import('../scripts/oepnv-meine-push.mjs'), logs = [];
  const opt = { liveDir: path.join(dir, 'live'), secret, now, base, stateFile: path.join(dir, 'gesendet.json'), log: (s) => logs.push(s) };
  const n1 = await pushMeine(opt), n2 = await pushMeine(opt);
  assert(n1 === 1 && n2 === 0 && posts.length === 1 && posts[0].url === `/${topic}` && /S1/.test(posts[0].title) && posts[0].tags.includes(id1), `einmal senden, dann merkt der Zustand (${n1}/${n2}: ${JSON.stringify(posts)})`);
  cached = `${JSON.stringify({ event: 'message', tags: ['train', id1] })}\n`;
  const n3 = await pushMeine({ ...opt, stateFile: path.join(dir, 'neu.json') });
  assert(n3 === 0 && posts.length === 1, 'ohne Zustand, aber schon im Thema: nicht noch einmal');
  assert(await pushMeine({ ...opt, secret: '' }) === 0, 'ohne Secret passiert nichts');
  assert(!logs.join(' ').includes(topic) && !/Hbf|S1/.test(logs.join(' ')), `Protokoll ohne Thema und Strecken (${logs.join(' | ')})`);
  srv.close(); await rm(dir, { recursive: true, force: true });
}

console.log(`\n${ok} ok, ${bad} Fehler`);
if (bad) process.exit(1);
