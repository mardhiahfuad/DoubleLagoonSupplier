import { db } from '../firebase.js';
import { collection, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc } from '../app.js';

const STATUS_LABEL = { AVAILABLE: 'Kosong', OCCUPIED: 'Berisi', MAINTENANCE: 'Penyelenggaraan' };

export async function render(el) {
  const [cagesSnap, speciesSnap, sizesSnap, batchSnap] = await Promise.all([
    getDocs(collection(db, 'cages')),
    getDocs(collection(db, 'fishSpecies')),
    getDocs(collection(db, 'sizeCategories')),
    getDocs(collection(db, 'fishBatches')),
  ]);
  const name = (snap, key) => Object.fromEntries(snap.docs.map((d) => [d.id, d.data()[key]]));
  const species = name(speciesSnap, 'name');
  const sizes = name(sizesSnap, 'name');
  const batches = Object.fromEntries(batchSnap.docs.map((d) => [d.id, d.data()]));
  const cages = cagesSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => a.code.localeCompare(b.code));

  if (!cages.length) {
    el.innerHTML = `<h1>Kolam & Stok</h1>
      <div class="msg err">Tiada data kolam. Admin: buka <a href="#/tetapan">Tetapan</a> dan tekan "Muat data awal".</div>`;
    return;
  }

  const count = (s) => cages.filter((c) => c.status === s).length;
  const cell = (c) => {
    const b = c.activeBatchId ? batches[c.activeBatchId] : null;
    const detail = c.status === 'OCCUPIED' && b
      ? `<small>${esc(species[b.speciesId] ?? '?')}</small><small>${esc(sizes[b.sizeId] ?? '?')}</small><small>${esc(b.currentQty)} ekor</small>`
      : '';
    return `<button type="button" class="cage ${esc(c.status)}" aria-label="Kolam ${esc(c.code)}, ${esc(STATUS_LABEL[c.status])}">
      <b>${esc(c.code)}</b><span class="tag ${esc(c.status)}">${esc(STATUS_LABEL[c.status] ?? c.status)}</span>${detail}</button>`;
  };

  el.innerHTML = `
    <h1>Kolam & Stok</h1>
    <div class="card legend">
      <span><span class="tag AVAILABLE">Kosong</span> ${count('AVAILABLE')}</span>
      <span><span class="tag OCCUPIED">Berisi</span> ${count('OCCUPIED')}</span>
      <span><span class="tag MAINTENANCE">Penyelenggaraan</span> ${count('MAINTENANCE')}</span>
      <span class="muted">Jumlah: ${cages.length}</span>
    </div>
    <div class="grid">${cages.map(cell).join('')}</div>`;
}
