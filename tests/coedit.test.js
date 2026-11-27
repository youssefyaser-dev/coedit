import test from 'node:test';
import assert from 'node:assert/strict';
import { Replica, applyText } from '../src/rga.js';
import { Room } from '../src/network.js';

const sync = (a, ops) => ops.forEach((o) => a.apply(o));
function typeText(r, s) { return [...s].map((c, i) => r.insert(r.length, c)); }

test('local typing builds text', () => {
  const a = new Replica('a'); typeText(a, 'hello'); a.insert(0, '>'); assert.equal(a.text(), '>hello');
  a.delete(1); assert.equal(a.text(), '>ello'); assert.equal(a.length, 5);
});
test('positions are bounds checked', () => {
  const a = new Replica('a'); assert.throws(() => a.insert(1, 'x'), RangeError); assert.throws(() => a.delete(0), RangeError);
});
test('remote replica receives the same text', () => {
  const a = new Replica('a'), b = new Replica('b'); sync(b, typeText(a, 'abc')); assert.equal(b.text(), 'abc');
});
test('concurrent inserts at the same spot converge to one order', () => {
  const a = new Replica('a'), b = new Replica('b'); const base = typeText(a, 'ac'); sync(b, base);
  const oa = a.insert(1, 'X'), ob = b.insert(1, 'Y');
  a.apply(ob); b.apply(oa); assert.equal(a.text(), b.text()); assert.equal(a.text().length, 4);
});
test('concurrent insert and delete of the neighbour both survive', () => {
  const a = new Replica('a'), b = new Replica('b'); sync(b, typeText(a, 'abc'));
  const d = a.delete(1), i = b.insert(2, '!'); a.apply(i); b.apply(d); assert.equal(a.text(), 'a!c'); assert.equal(b.text(), 'a!c');
});
test('delete is idempotent and duplicates are ignored', () => {
  const a = new Replica('a'), b = new Replica('b'); const ops = typeText(a, 'ab'); sync(b, ops); sync(b, ops);
  const d = a.delete(0); b.apply(d); b.apply(d); assert.equal(b.text(), 'b'); assert.equal(b.nodes.length, 2);
});
test('out of order delivery waits for dependencies', () => {
  const a = new Replica('a'), b = new Replica('b'); const ops = typeText(a, 'abc');
  b.apply(ops[2]); b.apply(ops[1]); assert.equal(b.text(), ''); assert.equal(b.pending.length, 2);
  b.apply(ops[0]); assert.equal(b.text(), 'abc'); assert.equal(b.pending.length, 0);
});
test('delete arriving before its insert is applied afterwards', () => {
  const a = new Replica('a'), b = new Replica('b'); const [i] = typeText(a, 'x'); const d = a.delete(0);
  b.apply(d); assert.equal(b.pending.length, 1); b.apply(i); assert.equal(b.text(), '');
});
test('applyText turns a text change into operations', () => {
  const a = new Replica('a'); applyText(a, 'hello world'); const ops = applyText(a, 'hello brave world');
  assert.equal(a.text(), 'hello brave world'); assert.equal(ops.length, 6); assert.ok(ops.every((o) => o.type === 'ins'));
  assert.equal(applyText(a, 'hello brave world').length, 0);
  applyText(a, 'hi'); assert.equal(a.text(), 'hi');
});

function rng(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
test('random edits delivered in random order converge on three replicas', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const r = rng(seed), reps = ['a', 'b', 'c'].map((n) => new Replica(n)), all = [];
    for (let step = 0; step < 60; step++) {
      const x = reps[Math.floor(r() * 3)];
      // each replica receives a random subset of what exists so far, then edits
      for (const o of all.filter(() => r() < 0.3)) x.apply(o);
      const op = x.length && r() < 0.3 ? x.delete(Math.floor(r() * x.length)) : x.insert(Math.floor(r() * (x.length + 1)), 'abcdef'[Math.floor(r() * 6)]);
      all.push(op);
    }
    for (const x of reps) for (const o of [...all].sort(() => r() - 0.5)) x.apply(o);
    assert.equal(reps[0].text(), reps[1].text(), 'seed ' + seed); assert.equal(reps[1].text(), reps[2].text(), 'seed ' + seed);
    assert.ok(reps.every((x) => x.pending.length === 0));
  }
});

test('room: offline edits merge after reconnecting', () => {
  const room = new Room(['nora', 'omar']); room.edit('nora', 'Plan: ship friday');
  room.setOnline('omar', false); room.edit('omar', 'Plan: ship friday morning'); room.edit('nora', 'Plan: ship on friday');
  assert.ok(room.pending('omar') > 0); assert.equal(room.converged(), false);
  room.setOnline('omar', true); assert.equal(room.converged(), true);
  assert.equal(room.r.nora.text(), room.r.omar.text()); assert.match(room.r.nora.text(), /on friday morning|friday morning/);
});
test('room: everyone offline then everyone online converges', () => {
  const room = new Room(['a', 'b', 'c']); for (const n of ['a', 'b', 'c']) room.setOnline(n, false);
  room.edit('a', 'one'); room.edit('b', 'two'); room.edit('c', 'three');
  for (const n of ['a', 'b', 'c']) room.setOnline(n, true);
  assert.equal(room.converged(), true); assert.equal(room.r.a.text().length, 11);
});

test('a cursor position settles repeated letters', () => {
  const a = new Replica('a'); applyText(a, 'ab');
  applyText(a, 'aab', 2); // typed an "a" after the first one
  assert.equal(a.text(), 'aab'); assert.equal(a.nodes[1].pk, `${a.nodes[0].id.clock}@a`);
  applyText(a, 'ab', 1); assert.equal(a.text(), 'ab'); assert.equal(a.nodes[1].dead, true);
});
test('typing a run at the same start in two offline copies keeps each run together', () => {
  const room = new Room(['x', 'y']); room.edit('x', 'tail'); room.setOnline('y', false);
  let cur = 'tail'; [...'AAB'].forEach((c, i) => { cur = cur.slice(0, i) + c + cur.slice(i); room.edit('x', cur, i + 1); });
  let cy = 'tail'; [...'xyz'].forEach((c, i) => { cy = cy.slice(0, i) + c + cy.slice(i); room.edit('y', cy, i + 1); });
  room.setOnline('y', true); assert.ok(room.converged());
  const t = room.r.x.text(); assert.ok(t === 'xyzAABtail' || t === 'AABxyztail', t);
});
