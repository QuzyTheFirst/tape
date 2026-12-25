import test from 'node:test';
import assert from 'node:assert/strict';
import { sendChoice } from '../js/mail.js';

const choice = { what: 'Кафе', task: 'Сядьте у окна', options: [
  { dateText: '26 декабря', from: '18:00', to: '20:00' }, { dateText: '27 декабря', from: '12:00', to: '15:00' }] };
const reply = (ok, success) => async () => ({ ok, json: async () => ({ success }) });

test('a sent choice reaches Web3Forms with every detail', async () => {
  let url, body;
  const fake = async (u, o) => { url = u; body = JSON.parse(o.body); return reply(true, true)(); };
  assert.equal(await sendChoice(choice, 2, 'key', fake), true);
  assert.equal(url, 'https://api.web3forms.com/submit');
  assert.equal(body.access_key, 'key');
  assert.match(body.subject, /2/);
  for (const part of ['Кафе', 'Сядьте у окна', '26 декабря, 18:00 - 20:00', '27 декабря, 12:00 - 15:00']) assert.ok(body.message.includes(part));
});
test('refusal, bad status and network errors count as not sent', async () => {
  assert.equal(await sendChoice(choice, 1, 'key', reply(true, false)), false);
  assert.equal(await sendChoice(choice, 1, 'key', reply(false, true)), false);
  assert.equal(await sendChoice(choice, 1, 'key', async () => { throw new Error('offline'); }), false);
});
test('without a key nothing is requested', async () => {
  let called = false;
  assert.equal(await sendChoice(choice, 1, '', async () => { called = true; }), false);
  assert.equal(called, false);
});
