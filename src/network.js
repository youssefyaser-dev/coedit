import { Replica, applyText } from './rga.js';

// A tiny network: operations sit in per-recipient queues while either side is offline.
export class Room {
  constructor(names) { this.r = Object.fromEntries(names.map((n) => [n, new Replica(n)])); this.online = Object.fromEntries(names.map((n) => [n, true])); this.queue = Object.fromEntries(names.map((n) => [n, []])); }
  names() { return Object.keys(this.r); }
  edit(name, text, cursor = null) { const ops = applyText(this.r[name], text, cursor); for (const o of ops) for (const to of this.names()) if (to !== name) this.queue[to].push({ from: name, op: o }); this.flush(); return ops.length; }
  setOnline(name, on) { this.online[name] = on; this.flush(); }
  flush() { for (const to of this.names()) { if (!this.online[to]) continue; const keep = []; for (const m of this.queue[to]) { if (this.online[m.from]) this.r[to].apply(m.op); else keep.push(m); } this.queue[to] = keep; } }
  pending(name) { return this.queue[name].length; }
  texts() { return Object.fromEntries(this.names().map((n) => [n, this.r[n].text()])); }
  converged() { const t = Object.values(this.texts()); return t.every((x) => x === t[0]) && this.names().every((n) => !this.queue[n].length && !this.r[n].pending.length); }
}
