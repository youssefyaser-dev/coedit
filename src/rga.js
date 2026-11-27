// Replicated growable array. Each character has a unique id (clock, site) and remembers the id it was typed after.
const cmp = (a, b) => (a.clock - b.clock) || (a.site < b.site ? -1 : a.site > b.site ? 1 : 0);
const key = (id) => `${id.clock}@${id.site}`;

export class Replica {
  constructor(site) { this.site = site; this.clock = 0; this.nodes = []; this.index = new Map(); this.pending = []; this.seen = new Set(); }

  text() { return this.nodes.filter((n) => !n.dead).map((n) => n.ch).join(''); }
  get length() { return this.nodes.reduce((s, n) => s + (n.dead ? 0 : 1), 0); }

  // position among visible characters -> index in nodes
  #visibleToIndex(pos) { let seen = 0; for (let i = 0; i < this.nodes.length; i++) { if (this.nodes[i].dead) continue; if (seen === pos) return i; seen++; } return this.nodes.length; }

  insert(pos, ch) {
    if (pos < 0 || pos > this.length) throw new RangeError('position out of range');
    const at = this.#visibleToIndex(pos);
    let origin = null; for (let i = at - 1; i >= 0; i--) { origin = this.nodes[i].id; break; }
    const op = { type: 'ins', id: { clock: ++this.clock, site: this.site }, origin, ch };
    this.#integrate(op); this.seen.add('i' + key(op.id)); return op;
  }
  delete(pos) {
    if (pos < 0 || pos >= this.length) throw new RangeError('position out of range');
    const n = this.nodes[this.#visibleToIndex(pos)]; const op = { type: 'del', target: n.id, id: { clock: ++this.clock, site: this.site } };
    n.dead = true; this.seen.add('d' + key(n.id)); return op;
  }

  #isInside(node, ancestorKey) { let k = node.pk; while (k !== null) { if (k === ancestorKey) return true; const j = this.index.get(k); k = this.nodes[j].pk; } return false; }

  // Place the new node right after its origin, past any sibling with a higher id (and that sibling's whole subtree).
  #integrate(op) {
    const ok = op.origin ? key(op.origin) : null;
    let i = ok ? this.index.get(ok) + 1 : 0;
    while (i < this.nodes.length && this.nodes[i].pk === ok && cmp(this.nodes[i].id, op.id) > 0) {
      const sk = key(this.nodes[i].id); i++;
      while (i < this.nodes.length && this.#isInside(this.nodes[i], sk)) i++;
    }
    this.nodes.splice(i, 0, { id: op.id, ch: op.ch, dead: false, pk: ok });
    this.index.clear(); this.nodes.forEach((n, j) => this.index.set(key(n.id), j));
  }

  ready(op) { return op.type === 'ins' ? !op.origin || this.index.has(key(op.origin)) : this.index.has(key(op.target)); }

  // Safe to call with duplicates and in any order. Ops whose dependency has not arrived yet wait in `pending`.
  apply(op) {
    const tag = (op.type === 'ins' ? 'i' : 'd') + key(op.type === 'ins' ? op.id : op.target);
    if (this.seen.has(tag)) return false;
    this.clock = Math.max(this.clock, op.id.clock);
    if (!this.ready(op)) { if (!this.pending.some((p) => p === op)) this.pending.push(op); return false; }
    if (op.type === 'ins') this.#integrate(op); else this.nodes[this.index.get(key(op.target))].dead = true;
    this.seen.add(tag);
    let progressed = true;
    while (progressed) { progressed = false; for (const p of [...this.pending]) { const at = this.pending.indexOf(p); if (at >= 0 && this.ready(p)) { this.pending.splice(at, 1); this.apply(p); progressed = true; } } }
    return true;
  }
}

// Turn "old text -> new text" into operations on a replica. A cursor position (where the caret is after the edit)
// settles repeated letters: typing the second "l" in "hello" is not the same as typing the first one.
export function applyText(replica, next, cursor = null) {
  const prev = replica.text(); let p = 0, s = 0;
  const grow = next.length - prev.length;
  if (cursor !== null && grow > 0 && next.slice(0, cursor - grow) + next.slice(cursor) === prev) { p = cursor - grow; s = prev.length - p; }
  else if (cursor !== null && grow < 0 && prev.slice(0, cursor) + prev.slice(cursor - grow) === next) { p = cursor; s = next.length - p; }
  else {
    while (p < prev.length && p < next.length && prev[p] === next[p]) p++;
    while (s < prev.length - p && s < next.length - p && prev[prev.length - 1 - s] === next[next.length - 1 - s]) s++;
  }
  const ops = [];
  for (let i = prev.length - s - p; i > 0; i--) ops.push(replica.delete(p));
  [...next.slice(p, next.length - s)].forEach((ch, k) => ops.push(replica.insert(p + k, ch)));
  return ops;
}
