// Laptop-Schritte (handbuch/laptop.md, scripts/laptop-check.mjs, 17.12.2026): Vergleich Vorlage ↔ eingespielte Datei, Anleitung nennt jede Vorlage
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { norm, firstDiff } from '../scripts/laptop-check.mjs';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let bad = 0; const assert = (c, m) => { if (!c) { console.error('FEHLER:', m); bad++; } else console.log('ok:', m); };

const tpl = '# Vorlage für x.yml\n# zweite Zeile\nname: X\non:\n  workflow_dispatch:\n', live = '# Nur über die Weboberfläche ändern\r\nname: X\r\non:\r\n  workflow_dispatch:   \r\n\r\n';
assert(firstDiff(tpl, live) === null, 'Kopfkommentar, Zeilenenden und Leerraum am Zeilenende zählen nicht');
assert(norm('\n# a\n\n# b\nname: X\n# bleibt\n') === 'name: X\n# bleibt', 'nur der Kommentar am Anfang fällt weg');
const d = firstDiff(tpl, live.replace('workflow_dispatch:', 'schedule:'));
assert(d?.line === 3 && d.want === 'workflow_dispatch:' && d.have === 'schedule:', `erste Abweichung mit Zeile und Soll (${JSON.stringify(d)})`);
assert(firstDiff(tpl, `${live}extra: 1\n`)?.want === '(Ende)', 'zusätzliche Zeile am Ende fällt auf');

// Anleitung: jede Vorlage und jede Zieldatei steht drin, die Vorlagen gibt es, der Rückweg zeigt auf einen festen Stand
const md = readFileSync(path.join(ROOT, 'handbuch/laptop.md'), 'utf8');
for (const f of ['collect', 'waechter', 'chronos', 'geo', 'oepnv-live']) {
  assert(existsSync(path.join(ROOT, 'scripts', `${f}-workflow.yml`)) && md.includes(`/main/scripts/${f}-workflow.yml`), `Vorlage scripts/${f}-workflow.yml vorhanden und in der Anleitung verlinkt`);
  assert(md.includes(`.github/workflows/${f}.yml`), `Zieldatei ${f}.yml in der Anleitung`);
}
assert((md.match(/raw\.githubusercontent\.com\/fcou1005\/mobility-pulse\/[0-9a-f]{40}\/\.github\/workflows\//g) || []).length === 3, 'Rückweg: drei Dateien auf festem Stand (40-stellige Kennung)');
assert(!/F3lixH3ni\/mobility-pulse|github\.com\/(?!fcou1005\/)[\w-]+\/mobility-pulse/.test(md), 'nur das Konto fcou1005 in den Adressen');
for (const id of ['L1', 'L2', 'L3', 'L4', 'L5']) assert(new RegExp(`^## ${id} `, 'm').test(md), `Schritt ${id} hat einen Abschnitt`);
if (bad) { console.error(`laptop: ${bad} fehlgeschlagen`); process.exit(1); } console.log('✓ laptop');
