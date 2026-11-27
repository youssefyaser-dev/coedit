import { Room } from './src/network.js';

const $ = (id) => document.getElementById(id);
const NAMES = ['Nora', 'Omar', 'Lina'];
const room = new Room(NAMES);
room.edit('Nora', 'Release notes for 2.4\n- faster search\n- new export dialog');
let sent = 0;

function render(keepFocus) {
  const conv = room.converged();
  $('badge').style.setProperty('--c', conv ? 'var(--n1)' : 'var(--a)');
  $('badge').textContent = conv ? 'All copies identical' : 'Copies differ, waiting to sync';
  NAMES.forEach((n, i) => {
    const el = document.querySelector(`[data-n="${n}"]`); if (!el) return;
    el.classList.toggle('off', !room.online[n]);
    const ta = el.querySelector('textarea'); if (ta.value !== room.r[n].text() && document.activeElement !== ta) ta.value = room.r[n].text();
    el.querySelector('.m').innerHTML = `<span>${room.r[n].text().length} chars, ${room.r[n].nodes.length} nodes</span><span class="${room.pending(n) ? 'q' : ''}">${room.pending(n)} waiting</span>`;
  });
  $('stat').textContent = `${sent} operations created. Deleted characters stay as hidden markers so late edits still find their place.`;
}

$('eds').innerHTML = NAMES.map((n, i) => `<section class="ed" data-n="${n}" style="--c:var(--n${i})"><div class="hd"><b>${n}</b><label>online<input class="sw" type="checkbox" checked></label></div><textarea spellcheck="false"></textarea><div class="meta m"></div></section>`).join('');
$('eds').addEventListener('input', (e) => {
  const sec = e.target.closest('.ed'); const n = sec.dataset.n;
  if (e.target.type === 'checkbox') { room.setOnline(n, e.target.checked); return render(); }
  sent += room.edit(n, e.target.value, e.target.selectionStart); render();
});
$('theme').onclick = () => { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? '' : 'dark'; };
render(); window.__ready = true; window.__room = room; window.__bump = (n) => { sent += n; };
