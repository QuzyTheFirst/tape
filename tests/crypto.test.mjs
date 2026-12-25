import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { newSalt, deriveKey, encryptTape, unlock } from '../js/crypto.js';
import { parseTapes } from '../tools/build-tapes.mjs';

async function sample() {
  const salt = newSalt(), codes = ['one', 'two', 'three'], items = [];
  for (const [i, code] of codes.entries()) {
    const payload = { n: i + 1, lines: [`line ${i + 1}`], previousCode: codes[i - 1] ?? null };
    items.push(await encryptTape(await deriveKey(code, salt), payload));
  }
  return { salt, items };
}

test('the right code opens its tape and every earlier one', async () => {
  const r = await unlock('three', await sample());
  assert.deepEqual(r.codes, ['one', 'two', 'three']);
  assert.deepEqual(r.tapes.map((t) => t.n), [1, 2, 3]);
});
test('capitals and spaces do not matter', async () => {
  assert.deepEqual((await unlock(' TWO ', await sample())).codes, ['one', 'two']);
});
test('a wrong or empty code opens nothing', async () => {
  const tapes = await sample();
  assert.equal(await unlock('four', tapes), null);
  assert.equal(await unlock('  ', tapes), null);
});
test('tape files are read by heading', () => {
  const t = parseTapes('# x\n\n## 0 Hey (no code)\nA\n\nB\n## 1 Name\nC\n');
  assert.deepEqual(t, [{ n: 0, name: 'Hey', lines: ['A', 'B'] }, { n: 1, name: 'Name', lines: ['C'] }]);
});

const source = ['private/tapes.ru.md', 'private/tapes.en.md'].find((f) => existsSync(f));
test('no published file contains a code or a private line', { skip: !source }, () => {
  const secret = parseTapes(readFileSync(source, 'utf8')).filter((t) => t.n > 0);
  const files = readdirSync('.', { recursive: true }).map((f) => f.replaceAll('\\', '/'))
    .filter((f) => !/^(private|docs|node_modules|\.git)(\/|$)/.test(f) && /\.(html|css|m?js|json|md)$/.test(f));
  assert.ok(files.includes('js/tapes.js'));
  const later = Object.entries(JSON.parse(readFileSync('private/places.json', 'utf8'))).filter(([d]) => d > 1).flatMap(([, p]) => p);
  for (const f of files) {
    const text = readFileSync(f, 'utf8').toLowerCase();
    for (const p of later) assert.ok(!text.includes(p.task.toLowerCase()), `${f} contains place ${p.n}`);
    for (const t of secret) {
      // Names are whole words, so an ordinary word that contains one is fine.
      const name = new RegExp(`(?<!\\p{L})${t.name.toLowerCase()}(?!\\p{L})`, 'u');
      assert.ok(!name.test(text), `${f} contains the name of tape ${t.n}`);
      for (const line of t.lines.filter((l) => l.length > 12)) {
        assert.ok(!text.includes(line.toLowerCase()), `${f} contains text of tape ${t.n}`);
      }
    }
  }
});
