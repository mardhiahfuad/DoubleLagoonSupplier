import { db } from '../firebase.js';
import { collection, getDocs, query, where } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc } from '../app.js';
import { gradeBatch } from '../gradingops.js';
import { todayStr } from '../orders.js';

const note = (box, text, ok = false) => {
  box.innerHTML = `<div class="msg ${ok ? 'ok' : 'err'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</div>`;
};

export async function render(el, doneMsg = '') {
  const [spS, szS, bS, cS, gS] = await Promise.all([
    getDocs(collection(db, 'fishSpecies')), getDocs(collection(db, 'sizeCategories')),
    getDocs(query(collection(db, 'fishBatches'), where('status', '==', 'ACTIVE'))),
    getDocs(collection(db, 'cages')), getDocs(collection(db, 'gradingRecords')),
  ]);
  const sp = Object.fromEntries(spS.docs.map((d) => [d.id, d.data().name]));
  const sizeDocs = szS.docs.map((d) => ({ id: d.id, ...d.data() }));
  const sz = Object.fromEntries(sizeDocs.map((s) => [s.id, s.name]));
  const batches = bS.docs.map((d) => ({ id: d.id, ...d.data() })).filter((b) => b.currentQty > 0)
    .sort((a, b) => a.cageCode.localeCompare(b.cageCode));
  const free = cS.docs.map((d) => ({ id: d.id, ...d.data() })).filter((c) => c.status === 'AVAILABLE' && !c.activeBatchId)
    .sort((a, b) => a.code.localeCompare(b.code));
  const recs = gS.docs.map((d) => d.data()).sort((a, b) => b.createdMs - a.createdMs).slice(0, 15);

  el.innerHTML = `
    <h1>Gred Ikan</h1>
    <p class="muted">Apabila ikan sudah cukup besar untuk saiz lain, pindahkan ke saiz baharu. Satu kolam hanya satu spesies dan satu saiz, jadi ikan yang dipisahkan ke saiz baharu mesti ke kolam kosong. Jika semua ikan dalam kolam bertukar saiz, kolam yang sama boleh dipakai.</p>
    ${doneMsg ? `<div class="msg ok" role="status">${esc(doneMsg)}</div>` : ''}
    <form id="gf" class="card"><h2>Rekod gred</h2>
      <label for="gb">Kolam dan batch semasa</label>
      <select id="gb"><option value="">Pilih...</option>${batches.map((b) =>
        `<option value="${esc(b.id)}">${esc(b.cageCode)} | ${esc(sp[b.speciesId] ?? '?')} | ${esc(sz[b.sizeId] ?? '?')} | ${b.currentQty} ekor</option>`).join('')}</select>
      <label for="gs">Saiz baharu</label><select id="gs"><option value="">Pilih...</option></select>
      <label for="gq">Bilangan ikan yang digred (ekor)</label><input id="gq" inputmode="numeric" required>
      <label for="gt">Letak di kolam</label><select id="gt"></select>
      <label for="gd">Tarikh gred</label><input id="gd" type="date" value="${todayStr()}" required>
      <label for="gr">Catatan (pilihan)</label><input id="gr" maxlength="200">
      <p><button type="submit">Simpan gred</button></p><div id="gm"></div></form>
    <div class="card"><h2>Sejarah gred terkini</h2>
      ${recs.map((r) => `<div class="row"><b>${esc(r.gradeDate)} | ${esc(sp[r.speciesId] ?? '')} | ${esc(sz[r.oldSizeId] ?? '?')} ke ${esc(sz[r.newSizeId] ?? '?')}</b>
        <small>${r.qty} ekor | kolam ${esc(r.fromCage)} ke ${esc(r.toCage)}${r.sourceClosed ? ' | batch lama ditutup' : ''}${r.remarks ? ' | ' + esc(r.remarks) : ''}</small></div>`).join('') || '<p class="muted">Belum ada rekod gred.</p>'}</div>`;

  const f = el.querySelector('#gf');
  const fill = () => {
    const b = batches.find((x) => x.id === f.gb.value);
    f.gs.innerHTML = '<option value="">Pilih...</option>' + sizeDocs
      .filter((s) => s.isActive !== false && (!b || s.id !== b.sizeId))
      .map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
    if (b) f.gq.value = b.currentQty;
    f.gt.innerHTML = (b ? `<option value="">Kolam sama (hanya jika semua ikan digred)</option>` : '')
      + free.map((c) => `<option value="${esc(c.id)}">${esc(c.code)} (kosong)</option>`).join('');
  };
  f.gb.addEventListener('change', fill);
  fill();
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const box = f.querySelector('#gm'); const btn = ev.submitter; btn.disabled = true;
    try {
      const q = f.gq.value.trim();
      if (!f.gb.value) throw new Error('Pilih kolam dan batch.');
      if (!/^\d+$/.test(q)) throw new Error('Bilangan mesti nombor bulat.');
      const b = batches.find((x) => x.id === f.gb.value);
      const toCage = f.gt.value ? free.find((c) => c.id === f.gt.value)?.code : b.cageCode;
      if (!confirm(`Gred ${q} ekor daripada kolam ${b.cageCode} ke saiz ${sz[f.gs.value] ?? '?'} di kolam ${toCage}?`)) { btn.disabled = false; return; }
      await gradeBatch({ batchId: f.gb.value, qty: Number(q), newSizeId: f.gs.value, targetCageId: f.gt.value,
        date: f.gd.value, remarks: f.gr.value });
      render(el, `Gred disimpan: ${q} ekor ke saiz ${sz[f.gs.value]} di kolam ${toCage}.`);
    } catch (e) { note(box, e.message); btn.disabled = false; }
  });
}
