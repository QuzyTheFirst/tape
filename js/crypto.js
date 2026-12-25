// Scrambles and opens tapes. Used by the site and by tools/build-tapes.mjs.
import { normalizeCode } from './logic.js';

const ROUNDS = 600000;
const toB64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export const newSalt = () => toB64(crypto.getRandomValues(new Uint8Array(16)));

export async function deriveKey(code, salt) {
  const raw = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(normalizeCode(code)), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64(salt), iterations: ROUNDS },
    raw, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptTape(key, payload) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(payload)));
  return { iv: toB64(iv), data: toB64(data) };
}

async function openOne(code, { salt, items }) {
  const key = await deriveKey(code, salt);
  for (const item of items) {
    try {
      const plain = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromB64(item.iv) }, key, fromB64(item.data));
      return JSON.parse(new TextDecoder().decode(plain));
    } catch { /* not this tape */ }
  }
  return null;
}

// Every tape carries the previous code, so one code restores the whole story so far.
export async function unlock(text, tapes) {
  let code = normalizeCode(text);
  if (!code) return null;
  const result = { codes: [], tapes: [] };
  while (code) {
    const tape = await openOne(code, tapes);
    if (!tape) return null;
    result.codes.unshift(code);
    result.tapes.unshift(tape);
    code = tape.previousCode;
  }
  return result;
}
