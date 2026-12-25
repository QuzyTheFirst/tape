// Turns the private tape texts into the encrypted js/tapes.js. Run: npm run tapes
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { newSalt, deriveKey, encryptTape } from '../js/crypto.js';
import { normalizeCode, PLACES, TOTAL_DATES } from '../js/logic.js';

export function parseTapes(text) {
  const tapes = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = line.match(/^## (\d+)\s+(.+?)(?:\s*\(.*\))?$/);
    if (heading) tapes.push({ n: Number(heading[1]), name: heading[2], lines: [] });
    else if (line && tapes.length) tapes.at(-1).lines.push(line.replace(/\[[^\]]*\]/g, '[static]')); // any [marker] is a glitch
  }
  return tapes;
}

async function build() {
  const file = ['private/tapes.ru.md', 'private/tapes.en.md'].find((f) => existsSync(f));
  const tapes = parseTapes(readFileSync(file, 'utf8'));
  const { scrap, tapes: staging } = JSON.parse(readFileSync('private/settings.json', 'utf8'));
  if (tapes.map((t) => t.n).join() !== [...Array(TOTAL_DATES + 1).keys()].join()) {
    throw new Error(`${file} must have tapes 0 to ${TOTAL_DATES}, in order`);
  }
  const codes = tapes.slice(1).map((t) => normalizeCode(t.name));
  const spelled = scrap.map((n, i) => codes[i][n - 1]).join('');
  if (spelled !== codes.at(-1)) throw new Error(`The last scrap spells "${spelled}", not "${codes.at(-1)}"`);

  const places = JSON.parse(readFileSync('private/places.json', 'utf8'));
  const all = Object.values(places).flat();
  if (new Set(all.map((p) => p.n)).size !== all.length) throw new Error('A place is listed twice');
  if (places[1].length !== PLACES) throw new Error(`Date 1 needs ${PLACES} places`);
  for (const p of all) {
    if (`${p.task} ${p.what}`.toLowerCase().includes(codes.at(-1))) throw new Error(`Place ${p.n} gives away the last word`);
  }

  const salt = newSalt();
  const items = [];
  for (const [i, code] of codes.entries()) {
    const payload = { ...tapes[i + 1], ...staging[i + 1], fresh: places[i + 2] ?? [], previousCode: codes[i - 1] ?? null };
    items.push(await encryptTape(await deriveKey(code, salt), payload));
  }
  const opening = { ...tapes[0], ...staging[0], fresh: places[1] };
  writeFileSync('js/tapes.js',
    '// Made by tools/build-tapes.mjs. Do not edit by hand.\n' +
    `export const OPENING = ${JSON.stringify(opening, null, 2)};\n` +
    `export const TAPES = ${JSON.stringify({ salt, items }, null, 2)};\n`);
  console.log(`${items.length} tapes encrypted from ${file}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) await build();
