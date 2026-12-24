// Run with: node --test delivery-planner/sync-demo/sync.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { FIELDS, compare, compareField, resolve, sync } from './sync.js';

const row = (owner = 'Ana', due = '2027-03-03', status = 'To do') => ({ owner, due, status });
const start = () => ({ base: { a: row(), b: row() }, plan: { a: row(), b: row() }, board: { a: row(), b: row() } });

test('one field, every case', () => {
  assert.equal(compareField(1, 1, 1), 'same');
  assert.equal(compareField(1, 2, 1), 'toBoard');
  assert.equal(compareField(1, 1, 2), 'toPlan');
  assert.equal(compareField(1, 2, 2), 'agree');
  assert.equal(compareField(1, 2, 3), 'conflict');
});

test('edits to different fields of the same task both survive', () => {
  const s = start();
  s.plan.a.due = '2027-03-09'; s.board.a.status = 'Done';
  const { state } = sync(s);
  assert.deepEqual(state.plan.a, row('Ana', '2027-03-09', 'Done'));
  assert.deepEqual(state.board.a, state.plan.a);
  assert.deepEqual(compare(state), []);
});

test('a conflict is left alone and comes up again until someone settles it', () => {
  const s = start();
  s.plan.a.due = '2027-03-09'; s.board.a.due = '2027-03-05';
  const once = sync(s).state;
  assert.equal(once.plan.a.due, '2027-03-09');
  assert.equal(once.board.a.due, '2027-03-05');
  assert.equal(sync(once).changes[0].kind, 'conflict');
  for (const side of ['plan', 'board']) {
    const done = resolve(once, 'a', 'due', side);
    assert.equal(done.plan.a.due, once[side].a.due);
    assert.equal(done.board.a.due, once[side].a.due);
    assert.deepEqual(compare(done), []);
  }
});

test('sync never changes the state it was given', () => {
  const s = start(); s.plan.a.owner = 'Leo';
  const copy = structuredClone(s); sync(s); resolve(s, 'a', 'owner', 'plan');
  assert.deepEqual(s, copy);
});

test('5,000 random edits: no edit is ever lost without a conflict being raised', () => {
  let seed = 7; const rnd = n => (seed = (seed * 16807) % 2147483647) % n;
  let s = start();
  for (let i = 0; i < 5000; i++) {
    s = structuredClone(s);
    for (let k = rnd(5); k > 0; k--) s[rnd(2) ? 'plan' : 'board'][rnd(2) ? 'a' : 'b'][FIELDS[rnd(3)]] = 'v' + rnd(4);
    const { state: next } = sync(s);
    for (const id of ['a', 'b']) for (const f of FIELDS) {
      const was = s.base[id][f], p = s.plan[id][f], b = s.board[id][f];
      if (p !== was && b !== was && p !== b) { assert.equal(next.plan[id][f], p); assert.equal(next.board[id][f], b); assert.equal(next.base[id][f], was); }
      else { const want = p !== was ? p : b; for (const side of ['base', 'plan', 'board']) assert.equal(next[side][id][f], want); }
    }
    assert.ok(sync(next).changes.every(c => c.kind === 'conflict')); // syncing twice does nothing new
    s = next;
    for (const c of sync(s).changes) if (rnd(2)) s = resolve(s, c.id, c.field, rnd(2) ? 'plan' : 'board');
  }
});
