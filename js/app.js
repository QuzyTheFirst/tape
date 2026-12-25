import { TEXT } from './content.js';
import { WEB3FORMS_KEY } from './config.js';
import { OPENING, TAPES } from './tapes.js';
import { unlock } from './crypto.js';
import { sendChoice } from './mail.js';
import { createScene } from './scene.js';
import * as L from './logic.js';

const CYRILLIC = /[а-яё]/i;
const STORE = 'date-tapes';
const DEMO = new URLSearchParams(location.search).has('demo');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const app = document.getElementById('app');
const scene = createScene(document.getElementById('scene'));
const opened = new Map(); // code -> tape, for this visit
const dayName = new Intl.DateTimeFormat('ru', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = new Intl.DateTimeFormat('ru', { weekday: 'short', day: 'numeric', month: 'long' });
const monthName = new Intl.DateTimeFormat('ru', { month: 'long', year: 'numeric' });
const weekday = new Intl.DateTimeFormat('ru', { weekday: 'short' });

let state = load();
let draft = {};
let leave = () => {}; // stops whatever the current screen is running
let playing = false;

function load() {
  try { return L.parseState(localStorage.getItem(STORE)); } catch { return L.newState(); }
}
function save(next) {
  state = next;
  try { localStorage.setItem(STORE, JSON.stringify(state)); } catch { /* private mode: works until closed */ }
}

// The font draws Cyrillic very wide, so runs of it get their own tighter span.
function addChar(el, ch) {
  const run = el.lastChild;
  const inRun = run?.className === 'ru';
  if (CYRILLIC.test(ch) || (inRun && ch === ' ')) {
    if (inRun) run.append(ch);
    else el.append(Object.assign(document.createElement('span'), { className: 'ru', textContent: ch }));
  } else if (run?.nodeType === Node.TEXT_NODE) run.data += ch;
  else el.append(ch);
}

function setText(el, text) {
  el.replaceChildren();
  for (const ch of text) addChar(el, ch);
}

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (typeof c === 'string') for (const ch of c) addChar(el, ch);
    else if (c != null && c !== false) el.append(c);
  }
  return el;
}
const button = (text, onclick, className = '') => h('button', { type: 'button', className, onclick }, text);
const title = (text) => h('h1', { tabIndex: -1 }, text);

function show(children, { list = false } = {}) {
  leave();
  leave = () => {};
  playing = false;
  app.className = list ? 'list' : '';
  app.replaceChildren(...children.filter(Boolean));
  scrollTo(0, 0);
  app.querySelector('h1')?.focus({ preventScroll: true });
  const count = state.codes.length, done = L.isFinished(state);
  document.body.classList.toggle('haunted', count >= 4 && !done);
  document.body.classList.toggle('clean', done);
  scene.set({
    damage: count >= 4 ? 0.5 : 0.3, distance: Math.min(1, 0.2 + count * 0.15),
    light: done ? 1 : Math.max(0, count - 3) / 4, figure: count >= 4 && !done ? 'glimpse' : 'off', clean: done,
  });
}

// ---------- shared pieces ----------
function progress() {
  const words = [[OPENING.name, null], ...state.codes.map((c) => [c, c])];
  const broken = state.codes.length - 3;
  return h('div', { className: 'panel' },
    broken >= 0 && h('div', {}, h('p', { className: 'dim' }, `${TEXT.points}: ${broken} / 4`), pointsRow(broken)),
    h('div', {}, h('p', { className: 'dim' }, TEXT.found),
      h('div', { className: 'words' }, words.map(([name, code]) => button(name.toUpperCase(), () => replay(code))))));
}
function pointsRow(broken) {
  const row = h('div', { className: 'points', ariaHidden: 'true' });
  row.innerHTML = [0, 1, 2, 3].map((i) =>
    `<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="10"/>${i < broken ? '<path class="broken" d="M3 4l26 25M28 3L4 29"/>' : ''}</svg>`).join('');
  return row;
}
async function replay(code) {
  if (!code) return player(OPENING, home);
  if (!opened.has(code)) {
    scene.burst(1500);
    remember(await unlock(code, TAPES));
  }
  if (opened.has(code)) player(opened.get(code), home);
}
function remember(result) {
  result?.codes.forEach((c, i) => opened.set(c, result.tapes[i]));
}
function codeForm() {
  const error = h('p', { className: 'error', role: 'alert' });
  const input = h('input', { name: 'code', autocomplete: 'off', autocapitalize: 'none', spellcheck: false, enterKeyHint: 'go' });
  const submit = h('button', { className: 'main' }, TEXT.unlock);
  return h('form', {
    className: 'panel',
    async onsubmit(e) {
      e.preventDefault();
      if (submit.disabled || !input.value.trim()) return;
      submit.disabled = true;
      setText(submit, TEXT.unlocking);
      setText(error, '');
      const result = await unlock(input.value, TAPES);
      submit.disabled = false;
      setText(submit, TEXT.unlock);
      scene.burst(result ? 900 : 500);
      if (!result) { setText(error, TEXT.errorCode); input.select(); return; }
      remember(result);
      save(L.applyCode(state, result.codes, [OPENING, ...result.tapes].map((t) => t.fresh)));
      player(result.tapes.at(-1), home);
    },
  }, h('label', {}, TEXT.codeLabel, input), error, submit);
}

// ---------- tape player ----------
function player(tape, after) {
  const box = h('div', { className: 'tape', ariaHidden: 'true' });
  const spoken = h('p', { style: 'position:absolute;padding:0;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)' },
    tape.lines.join(' ').replaceAll('[static]', '...'));
  let timer, skipped = false;
  const next = button(TEXT.skip, () => {
    if (next.dataset.done) return after();
    skipped = true;
  });
  show([h('h1', { tabIndex: -1 }, `${TEXT.entry} #${tape.n} ${tape.name}`.toUpperCase()), spoken, box, next]);
  document.body.classList.toggle('clean', !!tape.clean);
  scene.set({ damage: tape.damage, distance: tape.distance, light: tape.clean ? 1 : (tape.points ?? 0) / 4, figure: tape.still ? 'still' : 'off', clean: !!tape.clean });
  playing = tape.reverse ? 'reverse' : true;
  let stopped = false;
  leave = () => { stopped = true; clearTimeout(timer); };
  const scary = !tape.clean && !tape.still;
  const hold = (ms) => new Promise((r) => { timer = setTimeout(r, ms); }); // cannot be skipped
  const wait = (ms) => new Promise((r) => { timer = setTimeout(r, skipped || calm.matches ? 0 : ms); });

  (async () => {
    await wait(900);
    for (const [i, line] of tape.lines.entries()) {
      const p = box.appendChild(h('p'));
      const last = i === tape.lines.length - 1;
      if (scary) scene.set(last ? { figure: 'present', damage: 1 } : { damage: tape.damage * (0.5 + 0.8 * i / tape.lines.length) });
      for (const part of line.split(/(\[static\])/)) {
        if (part === '[static]') {
          p.append(h('span', { className: 'noise' }, '▓▒░▒▓░▒'));
          box.scrollTop = box.scrollHeight;
          scene.burst(500);
          await wait(600);
        } else for (const ch of part) {
          if (stopped) return;
          addChar(p, ch);
          box.scrollTop = box.scrollHeight;
          if (!skipped) await wait(/[.?!]/.test(ch) ? 260 : 42);
        }
      }
      await wait(1000);
      if (stopped) return;
    }
    if (scary) { // he stays a moment, then the tape cuts to noise and an empty tunnel
      next.disabled = true;
      await hold(2300);
      scene.burst(900);
      await hold(300);
      scene.set({ figure: 'off', damage: tape.damage });
      await hold(600);
      next.disabled = false;
    }
    setText(next, TEXT.next);
    next.className = 'main';
    next.dataset.done = '1';
  })();
}

// ---------- screens ----------
function home() {
  if (L.isFinished(state)) return ending();
  if (state.choice) return waiting();
  return ideas();
}
function intro() {
  show([button(TEXT.play, () => { scene.burst(1200); scene.flash(); player(OPENING, ideas); }, 'main')]);
}
function enterCode(back) {
  show([title(TEXT.codeTitle), codeForm(), button(TEXT.back, back)]);
}
const places = () => (state.codes.length ? state.places : OPENING.fresh);
function ideas() {
  show([
    title(TEXT.ideasTitle),
    places().some((p) => p.arranged) && h('p', { className: 'dim' }, h('span', { className: 'mark' }, '* '), TEXT.arrangedNote),
    h('ul', { className: 'ideas' }, places().map((idea, i) => h('li', {}, h('button', {
      type: 'button',
      onclick: () => { draft = { idea }; calendar(); },
    }, h('span', { className: 'num' }, `${TEXT.trace} ${i + 1}`),
    h('span', { className: 'place' }, idea.what, idea.arranged && h('span', { className: 'mark' }, ' *')),
    h('span', { className: 'text' }, idea.task))))),
    progress(),
    button(TEXT.haveCode, () => enterCode(ideas), 'link'),
  ], { list: true });
}
function calendar(shift = 0) {
  draft.days ??= new Map(); // ISO day -> { from, to }
  const { days: picked } = draft;
  const now = new Date(), min = L.earliestDate(draft.idea, now);
  const first = new Date(min.getFullYear(), min.getMonth() + shift, 1);
  const length = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const next = button(TEXT.next, times, 'main');
  const cells = [], buttons = [];
  const refresh = () => {
    next.disabled = !picked.size;
    for (const [el, iso, open] of buttons) {
      el.ariaPressed = String(picked.has(iso));
      el.disabled = !open || (picked.size >= L.MAX_DAYS && !picked.has(iso));
    }
  };
  for (let i = 0; i < 7; i++) cells.push(h('span', { className: 'wd' }, weekday.format(new Date(2024, 0, 1 + i)))); // a Monday
  for (let i = 0; i < (first.getDay() + 6) % 7; i++) cells.push(h('span'));
  for (let d = 1; d <= length; d++) {
    const date = new Date(first.getFullYear(), first.getMonth(), d), iso = L.toISO(date);
    const el = h('button', { type: 'button', ariaLabel: dayName.format(date), onclick: () => {
      if (!picked.delete(iso)) picked.set(iso, null);
      refresh();
    } }, String(d));
    buttons.push([el, iso, date >= min]);
    cells.push(el);
  }
  refresh();
  const arrow = (text, label, to, disabled) =>
    h('button', { type: 'button', ariaLabel: label, disabled, onclick: () => calendar(to) }, text);
  show([
    title(TEXT.dateTitle), h('p', { className: 'dim' }, TEXT.dateHint),
    h('div', { className: 'panel' },
      h('div', { className: 'cal-head' }, arrow('<', TEXT.prevMonth, shift - 1, shift === 0),
        h('span', {}, monthName.format(first)), arrow('>', TEXT.nextMonth, shift + 1, shift === 5)),
      h('div', { className: 'cal' }, cells)),
    h('div', { className: 'row' }, button(TEXT.back, ideas), next),
  ]);
}
function times() {
  const slots = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
  const select = (options, value, label) => {
    const el = h('select', { ariaLabel: label }, options.map((o) => h('option', { value: o }, o)));
    el.value = value;
    return el;
  };
  const error = h('p', { className: 'error', role: 'alert' });
  const rows = [...draft.days.keys()].sort().map((iso) => {
    const saved = draft.days.get(iso), day = dayName.format(L.fromISO(iso));
    return { iso, day, touched: !!saved,
      from: select(slots, saved?.from ?? '18:00', `${day}, ${TEXT.from}`),
      to: select([...slots.slice(1), '23:59'], saved?.to ?? '21:00', `${day}, ${TEXT.to}`) };
  });
  for (const [i, row] of rows.entries()) for (const side of ['from', 'to']) {
    row[side].addEventListener('change', () => {
      row.touched = true;
      if (i === 0) for (const r of rows) if (!r.touched) r[side].value = row[side].value; // same time until changed
    });
  }
  const keep = () => rows.forEach((r) => draft.days.set(r.iso, { from: r.from.value, to: r.to.value }));
  show([
    title(TEXT.timeTitle), h('p', { className: 'dim' }, TEXT.timeHint),
    h('div', { className: 'panel' }, rows.map((r) => h('div', { className: 'day' }, h('p', {}, r.day),
      h('div', { className: 'times' }, r.from, h('span', { ariaHidden: 'true' }, '-'), r.to))), error),
    h('div', { className: 'row' }, button(TEXT.back, () => { keep(); calendar(); }), button(TEXT.next, () => {
      for (const r of rows) {
        const result = L.checkTime(L.fromISO(r.iso), r.from.value, r.to.value, new Date());
        if (result === 'ok') continue;
        setText(error, `${r.day}. ${result === 'order' ? TEXT.errorOrder : TEXT.errorPast}`);
        r.from.focus();
        return;
      }
      keep();
      confirm();
    }, 'main')),
  ]);
}
const dayText = (o) => dayName.format(L.fromISO(o.date));
function summary(place, options) {
  return [
    h('p', { className: 'place' }, place?.what ?? ''), h('p', {}, place?.task ?? ''), h('hr'),
    h('p', { className: 'dim' }, TEXT.options),
    h('div', { className: 'options' }, options.map((o) => h('div', {},
      h('span', {}, shortDay.format(L.fromISO(o.date))), h('span', { className: 'hours' }, `${o.from} - ${o.to}`)))),
  ];
}
function confirm() {
  const { idea } = draft;
  const options = [...draft.days].sort().map(([date, t]) => ({ date, ...t }));
  const error = h('p', { className: 'error', role: 'alert' });
  const back = button(TEXT.back, times);
  const send = button(TEXT.send, async () => {
    if (send.disabled) return;
    if (options.some((o) => L.checkTime(L.fromISO(o.date), o.from, o.to, new Date()) === 'past')) {
      setText(error, TEXT.errorPast);
      return;
    }
    send.disabled = back.disabled = true;
    setText(send, TEXT.sending);
    setText(error, '');
    const sent = DEMO || await sendChoice(
      { what: idea.what, task: idea.task, arranged: idea.arranged, options: options.map((o) => ({ ...o, dateText: dayText(o) })) },
      L.dateNumber(state), WEB3FORMS_KEY);
    if (sent) {
      save(L.choose(state, { idea: idea.n, options }));
      scene.burst(600);
      return waiting();
    }
    send.disabled = back.disabled = false;
    setText(send, TEXT.send);
    setText(error, TEXT.errorSend);
  }, 'main');
  show([title(TEXT.confirmTitle), h('div', { className: 'panel' }, summary(idea, options), error),
    h('div', { className: 'row' }, back, send)]);
}
function waiting() {
  const c = state.choice;
  show([
    title(TEXT.waitingTitle), h('p', {}, TEXT.waitingText),
    h('div', { className: 'panel' }, summary(places().find((p) => p.n === c.idea), c.options),
      button(TEXT.change, () => { save(L.changeChoice(state)); ideas(); }, 'link')),
    codeForm(), progress(),
  ], { list: true });
}
function ending() {
  show([title(TEXT.endTitle), h('p', {}, TEXT.endText), progress()]);
}

// ---------- clock ----------
const clock = document.getElementById('hud-clock');
let offset = 0;
function tick() {
  if (playing === 'reverse') offset -= 2000; // one second back for each second forward
  else if (!playing) offset = 0;
  const d = new Date(Date.now() + offset);
  clock.textContent = `${d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' }).replace(',', '').toUpperCase()} ${d.toLocaleTimeString('en-GB')}`;
}
tick();
setInterval(tick, 1000);
if (state.codes.length || state.choice) home(); else intro();
