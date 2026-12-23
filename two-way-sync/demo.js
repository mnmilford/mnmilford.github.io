import { FIELDS, compare, resolve, sync } from './sync.js';

const TASKS = { copy: 'Write the homepage copy', design: 'Approve the final design', pay: 'Set up online payments', test: 'Test on phones', launch: 'Launch the new site' };
const LABEL = { owner: 'Owner', due: 'Due', status: 'Status' };
const OPTIONS = { owner: ['Ana', 'Kim', 'Leo', 'Sam'], status: ['To do', 'In progress', 'Blocked', 'Done'] };
// weekdays in March 2027
const DAYS = Array.from({ length: 26 }, (_, i) => `2027-03-${String(i + 1).padStart(2, '0')}`).filter(d => new Date(d + 'T12:00').getDay() % 6);
OPTIONS.due = DAYS;
const TOOL = { plan: 'Project plan', board: 'Team board' };

function morning() {
  const t = (owner, due, status) => ({ owner, due, status });
  const base = {
    copy: t('Ana', '2027-03-03', 'In progress'), design: t('Kim', '2027-03-05', 'To do'), pay: t('Leo', '2027-03-10', 'In progress'),
    test: t('Sam', '2027-03-12', 'To do'), launch: t('Ana', '2027-03-16', 'To do'),
  };
  const s = { base, plan: structuredClone(base), board: structuredClone(base) };
  s.plan.copy.due = '2027-03-04';   s.board.copy.status = 'Done';       // same task, different fields
  s.plan.design.owner = 'Ana';                                          // plan only
  s.plan.pay.due = '2027-03-12';    s.board.pay.due = '2027-03-17';     // conflict
  s.board.pay.status = 'Blocked';                                       // board only
  s.plan.launch.due = s.board.launch.due = '2027-03-18';                // both made the same change
  return s;
}

let state = morning();
let held = new Set();        // conflicts a sync has already stopped on: "task.field"
let report = null;           // what the last sync did
const $ = id => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const show = (field, v) => field === 'due' ? new Date(v + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : v;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const key = c => c.id + '.' + c.field;

// ---------- the two plans (built once, so typing never loses focus) ----------
const cells = {};
for (const [id, name] of Object.entries(TASKS)) {
  const row = el('div', { className: 'row' }, el('h3', { textContent: name }));
  for (const side of ['plan', 'board']) {
    const box = el('div', { className: 'side' }, el('div', { className: 'tool', textContent: TOOL[side] }));
    for (const field of FIELDS) {
      const inputId = [side, id, field].join('-');
      const input = el('select', {}, ...OPTIONS[field].map(o => el('option', { value: o, textContent: show(field, o) })));
      input.id = inputId;
      input.setAttribute('aria-label', `${LABEL[field]}, ${name}, ${TOOL[side].toLowerCase()}`);
      const was = el('small', { id: inputId + '-was' });
      input.setAttribute('aria-describedby', was.id);
      input.addEventListener('change', () => {
        state = structuredClone(state);
        state[side][id][field] = input.value;
        render();
      });
      const f = el('div', { className: 'f' }, el('label', { htmlFor: inputId, textContent: LABEL[field] }), input, was);
      cells[inputId] = { f, input, was };
      box.append(f);
    }
    row.append(box);
  }
  $('board').append(row);
}

// ---------- drawing ----------
function render() {
  const changes = compare(state);
  const conflicts = new Set(changes.filter(c => c.kind === 'conflict').map(key));
  held = new Set([...held].filter(k => conflicts.has(k)));   // edited until both agree: no longer a conflict

  for (const id of Object.keys(TASKS)) for (const field of FIELDS) for (const side of ['plan', 'board']) {
    const { f, input, was } = cells[[side, id, field].join('-')];
    const value = state[side][id][field], before = state.base[id][field];
    if (input.value !== value) input.value = value;
    const isHeld = held.has(id + '.' + field), changed = value !== before;
    f.className = 'f' + (isHeld ? ' held' : changed ? ' changed' : '');
    was.textContent = isHeld ? 'Needs a decision' : changed ? 'was ' + show(field, before) : '';
  }

  const fresh = changes.filter(c => !held.has(key(c)));
  const edits = fresh.reduce((n, c) => n + (c.kind === 'conflict' || c.kind === 'agree' ? 2 : 1), 0);
  $('count').textContent = [
    edits ? `${plural(edits, 'edit')} since the last sync` : held.size ? '' : 'Both sides match',
    held.size ? `${plural(held.size, 'conflict')} to settle` : '',
  ].filter(Boolean).join(', ');
  renderReport();
}

function renderReport() {
  const box = $('results');
  box.hidden = !report;
  if (!report) return;
  const by = kind => report.filter(c => c.kind === kind);
  const list = (title, items, text) => items.length ? [el('h3', { textContent: title }), el('ul', {}, ...items.map(c => el('li', {}, ...[].concat(text(c)))))] : [];
  const name = c => `${TASKS[c.id]}: ${LABEL[c.field].toLowerCase()} `;
  const move = c => `${name(c)}changed from ${show(c.field, c.was)} to ${show(c.field, c.kind === 'toPlan' ? c.board : c.plan)}`;

  const open = compare(state).filter(c => held.has(key(c)));
  const settled = by('conflict').filter(c => !held.has(key(c)));
  const boardOnly = by('toPlan').length + by('conflict').length;

  box.replaceChildren(
    el('h2', { textContent: report.length ? 'What the sync did' : 'Nothing to sync' }),
    ...(report.length ? [] : [el('p', { textContent: 'Both sides already matched. Change something above and try again.' })]),
    ...list('Needs a person', open, c => {
      const pick = side => {
        const b = el('button', { type: 'button', textContent: `Use ${show(c.field, c[side])}` });
        b.setAttribute('aria-label', `Use ${show(c.field, c[side])} from the ${TOOL[side].toLowerCase()} for ${TASKS[c.id]}`);
        b.addEventListener('click', () => { state = resolve(state, c.id, c.field, side); render(); box.focus({ preventScroll: true }); });
        return b;
      };
      return el('div', { className: 'pick' }, el('span', { textContent: `${name(c)}is ${show(c.field, c.plan)} in the plan and ${show(c.field, c.board)} on the board` }), pick('plan'), pick('board'));
    }),
    ...list('Settled', settled, c => {
      const p = state.plan[c.id][c.field], b = state.board[c.id][c.field];
      return p === b ? `${name(c)}is now ${show(c.field, p)} on both sides` : `${name(c)}was edited again after this sync`;
    }),
    ...list('Sent to the board', by('toBoard'), move),
    ...list('Brought into the plan', by('toPlan'), move),
    ...list('Already the same', by('agree'), c => `${name(c)}was changed to ${show(c.field, c.plan)} on both sides`),
    ...(boardOnly ? [el('p', { className: 'lost', textContent: `If the plan had simply overwritten the board, ${plural(boardOnly, 'edit')} from the team would be gone.` })] : []),
  );
}

$('sync').addEventListener('click', () => {
  const r = sync(state);
  state = r.state; report = r.changes;
  held = new Set(r.changes.filter(c => c.kind === 'conflict').map(key));
  render();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  $('results').focus({ preventScroll: true });
  $('results').scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
});
$('reset').addEventListener('click', () => { state = morning(); held = new Set(); report = null; render(); });
render();
