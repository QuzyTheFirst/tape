// Rules of the game. No page access here, so everything can be tested.
export const TOTAL_DATES = 7;
export const ARRANGE_DAYS = 7;
export const PLACES = 5;
export const MAX_DAYS = 5;

export const normalizeCode = (text) =>
  text.normalize('NFC').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, '');

export const toISO = (d) =>
  [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');

export function fromISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export const earliestDate = (idea, now) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + (idea.arranged ? ARRANGE_DAYS : 0));

export function checkTime(date, from, to, now) {
  if (from >= to) return 'order'; // "HH:MM" sorts correctly as text
  const [h, m] = from.split(':').map(Number);
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h, m);
  return start < now ? 'past' : 'ok';
}

export const newState = () => ({ codes: [], used: [], places: [], choice: null });
export const choose = (state, choice) => ({ ...state, choice });
export const changeChoice = (state) => ({ ...state, choice: null });
export const dateNumber = (state) => state.codes.length + 1;
export const isFinished = (state) => state.codes.length >= TOTAL_DATES;

// Five places per date: the new ones, topped up with earlier ones she did not choose.
export function pickPlaces(groups, used) {
  const fresh = groups.at(-1);
  const left = groups.slice(0, -1).flat().filter((p) => !used.includes(p.n));
  const extra = Array.from({ length: Math.min(PLACES - fresh.length, left.length) },
    (_, i) => left[(groups.length + i) % left.length]);
  return [...fresh, ...extra];
}

// groups: the new places of every date so far, including the one that just opened.
export function applyCode(state, codes, groups) {
  if (codes.length <= state.codes.length) return state;
  const used = state.choice ? [...state.used, state.choice.idea] : state.used;
  const places = codes.length < TOTAL_DATES ? pickPlaces(groups, used) : [];
  return { codes, used, places, choice: null };
}

export function parseState(json) {
  try {
    const s = JSON.parse(json);
    const c = s.choice;
    const ok =
      Array.isArray(s.codes) && s.codes.length <= TOTAL_DATES && s.codes.every((x) => typeof x === 'string') &&
      Array.isArray(s.used) && s.used.every(Number.isInteger) &&
      Array.isArray(s.places) && s.places.every((p) => Number.isInteger(p.n) && typeof p.task === 'string' && typeof p.what === 'string') &&
      (s.places.length > 0) === (s.codes.length > 0 && s.codes.length < TOTAL_DATES) &&
      (c === null || (Number.isInteger(c.idea) && Array.isArray(c.options) && c.options.length > 0 &&
        c.options.every((o) => /^\d{4}-\d\d-\d\d$/.test(o.date) && /^\d\d:\d\d$/.test(o.from) && /^\d\d:\d\d$/.test(o.to))));
    if (ok) return { codes: s.codes, used: s.used, places: s.places, choice: c };
  } catch { /* fall through to a fresh start */ }
  return newState();
}
