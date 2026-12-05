import { db } from '../firebase.js';
import { collection, getDocs, query, where }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc } from '../app.js';
import { startBatch, recordMovement, closeBatch } from '../stockops.js';
import { MOVEMENT } from '../stock.js';

const STATUS_LABEL = { AVAILABLE: 'Kosong', OCCUPIED: 'Berisi', MAINTENANCE: 'Penyelenggaraan' };
let HIDDEN = new Set(); // id spesies/saiz yang dinyahaktifkan: tidak muncul dalam pilihan baharu
const opt = (map, sel) => Object.entries(map).filter(([id]) => !HIDDEN.has(id)).map(([id, n]) =>
  `<option value="${esc(id)}"${id === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');

export async function render(el, selectedId = null) {
  const [cagesSnap, speciesSnap, sizesSnap, batchSnap] = await Promise.all([
    getDocs(collection(db, 'cages')),
    getDocs(collection(db, 'fishSpecies')),
    getDocs(collection(db, 'sizeCategories')),
    getDocs(query(collection(db, 'fishBatches'), where('status', '==', 'ACTIVE'))),
  ]);
  const toMap = (snap) => Object.fromEntries(snap.docs.map((d) => [d.id, d.data().name]));
  const species = toMap(speciesSnap);
  HIDDEN = new Set([...speciesSnap.docs, ...sizesSnap.docs].filter((d) => d.data().isActive === false).map((d) => d.id));
  const sizes = toMap(sizesSnap);
  const batches = Object.fromEntries(batchSnap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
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
    return `<button type="button" class="cage ${esc(c.status)}" data-id="${esc(c.id)}"
        aria-label="Kolam ${esc(c.code)}, ${esc(STATUS_LABEL[c.status])}"${c.id === selectedId ? ' aria-pressed="true"' : ''}>
      <b>${esc(c.code)}</b><span class="tag ${esc(c.status)}">${esc(STATUS_LABEL[c.status] ?? c.status)}</span>${detail}</button>`;
  };

  el.innerHTML = `
    <h1>Kolam & Stok</h1>
    <div class="card legend">
      <span><span class="tag AVAILABLE">Kosong</span> ${count('AVAILABLE')}</span>
      <span><span class="tag OCCUPIED">Berisi</span> ${count('OCCUPIED')}</span>
      <span><span class="tag MAINTENANCE">Penyelenggaraan</span> ${count('MAINTENANCE')}</span>
      <span class="muted">Jumlah: ${cages.length}. Tekan satu kolam untuk urus.</span>
    </div>
    <div id="panel"></div>
    <div class="grid">${cages.map(cell).join('')}</div>`;

  const reload = (id) => render(el, id);
  el.querySelectorAll('.cage').forEach((btn) => btn.addEventListener('click', () => {
    const c = cages.find((x) => x.id === btn.dataset.id);
    showPanel(el.querySelector('#panel'), c, batches[c.activeBatchId], species, sizes, reload);
    el.querySelector('#panel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }));
  if (selectedId) {
    const c = cages.find((x) => x.id === selectedId);
    if (c) showPanel(el.querySelector('#panel'), c, batches[c.activeBatchId], species, sizes, reload);
  }
}

function msg(box, text, ok = false) {
  box.innerHTML = `<div class="msg ${ok ? 'ok' : 'err'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</div>`;
}

async function showPanel(panel, cage, batch, species, sizes, reload) {
  if (cage.status === 'MAINTENANCE') {
    panel.innerHTML = `<div class="card"><h2>Kolam ${esc(cage.code)}</h2><p>Kolam ini dalam penyelenggaraan.</p></div>`;
    return;
  }
  if (cage.status === 'AVAILABLE' || !batch) {
    panel.innerHTML = `<div class="card"><h2>Kolam ${esc(cage.code)}: mulakan batch baru</h2>
      <form id="nb">
        <label for="sp">Spesies</label><select id="sp" required><option value="">Pilih...</option>${opt(species)}</select>
        <label for="sz">Saiz</label><select id="sz" required><option value="">Pilih...</option>${opt(sizes)}</select>
        <label for="q">Bilangan ikan (ekor)</label><input id="q" inputmode="numeric" required>
        <label for="nt">Catatan (pilihan)</label><input id="nt" maxlength="200">
        <p><button type="submit">Mulakan batch</button></p>
      </form><div id="m"></div></div>`;
    const f = panel.querySelector('#nb');
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const btn = f.querySelector('button'); btn.disabled = true;
      try {
        await startBatch({ cageId: cage.id, speciesId: f.sp.value, sizeId: f.sz.value,
          qty: Number(f.q.value.trim()), note: f.nt.value.trim() });
        reload(cage.id);
      } catch (e) { msg(panel.querySelector('#m'), e.message); btn.disabled = false; }
    });
    return;
  }

  panel.innerHTML = `<div class="card">
    <h2>Kolam ${esc(cage.code)}: ${esc(species[batch.speciesId] ?? '?')}, ${esc(sizes[batch.sizeId] ?? '?')}</h2>
    <p><strong>Stok semasa: ${esc(batch.currentQty)} ekor</strong> <span class="muted">(mula: ${esc(batch.initialQty)})</span></p>
    <form id="mv">
      <label for="t">Jenis</label>
      <select id="t">${Object.entries(MOVEMENT).filter(([k, v]) => k !== 'HARVEST' && !v.system)
        .map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join('')}</select>
      <label for="q">Bilangan (ekor)</label><input id="q" inputmode="numeric" required>
      <label for="r">Sebab (wajib untuk pelarasan)</label><input id="r" maxlength="200">
      <p><button type="submit">Simpan pergerakan</button></p>
    </form>
    <div id="m"></div>
    <p><button id="close" class="secondary">Tutup batch (stok mesti 0)</button></p>
    <h2>Sejarah terkini</h2><div id="hist" class="muted">Memuatkan...</div></div>`;

  const f = panel.querySelector('#mv');
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = f.querySelector('button'); btn.disabled = true;
    try {
      await recordMovement({ batchId: batch.id, type: f.t.value, qty: Number(f.q.value.trim()), reason: f.r.value });
      reload(cage.id);
    } catch (e) { msg(panel.querySelector('#m'), e.message); btn.disabled = false; }
  });
  panel.querySelector('#close').addEventListener('click', async () => {
    if (!confirm(`Tutup batch di kolam ${cage.code}?`)) return;
    try { await closeBatch({ batchId: batch.id }); reload(cage.id); }
    catch (e) { msg(panel.querySelector('#m'), e.message); }
  });

  try {
    const h = await getDocs(query(collection(db, 'stockMovements'), where('batchId', '==', batch.id)));
    const rows = h.docs.map((d) => d.data())
      .sort((a, b) => (b.at?.toMillis?.() ?? Infinity) - (a.at?.toMillis?.() ?? Infinity)).slice(0, 8);
    panel.querySelector('#hist').innerHTML = !rows.length ? 'Tiada rekod.' : `<ul>${rows.map((x) => {
      const when = x.at?.toDate ? x.at.toDate().toLocaleString('ms-MY') : '';
      return `<li>${esc(when)}: ${esc(MOVEMENT[x.type]?.label ?? x.type)} ${esc(x.quantity)} (baki ${esc(x.balanceAfter)})${x.reason ? ' - ' + esc(x.reason) : ''}</li>`;
    }).join('')}</ul>`;
  } catch (e) {
    console.error(e);
    panel.querySelector('#hist').textContent = 'Sejarah belum dapat dipaparkan .';
  }
}
