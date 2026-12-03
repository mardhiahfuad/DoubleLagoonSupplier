import { db } from '../firebase.js';
import { collection, getDocs, query, where } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc } from '../app.js';
import { createOrder, listItems, confirmOrder, cancelOrder } from '../orderops.js';
import { STATUS_LABEL, availableStock, todayStr } from '../orders.js';
import { findPrice } from '../pricing.js';
import { parseKg, formatRM, formatKg } from '../money.js';

let HIDDEN = new Set(); // id spesies/saiz yang dinyahaktifkan: tidak muncul dalam pilihan baharu
const opt = (map) => Object.entries(map).filter(([id]) => !HIDDEN.has(id)).map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('');
const note = (box, text, ok = false) => {
  box.innerHTML = `<div class="msg ${ok ? 'ok' : 'err'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</div>`;
};
const fmtMs = (ms) => new Date(ms).toLocaleString('ms-MY');

export async function render(el, selectedId = null, filter = 'ACTIVE') {
  const [cSnap, spSnap, szSnap, bSnap, pSnap, oSnap] = await Promise.all([
    getDocs(collection(db, 'customers')),
    getDocs(collection(db, 'fishSpecies')),
    getDocs(collection(db, 'sizeCategories')),
    getDocs(query(collection(db, 'fishBatches'), where('status', '==', 'ACTIVE'))),
    getDocs(collection(db, 'customerPrices')),
    getDocs(collection(db, 'salesOrders')),
  ]);
  const toMap = (s) => Object.fromEntries(s.docs.map((d) => [d.id, d.data().name]));
  const species = toMap(spSnap);
  const sizes = toMap(szSnap);
  HIDDEN = new Set([...spSnap.docs, ...szSnap.docs].filter((d) => d.data().isActive === false).map((d) => d.id));
  const customers = cSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((c) => c.isActive !== false).sort((a, b) => a.name.localeCompare(b.name));
  const batches = bSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const prices = pSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const orders = oSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdMs ?? 0) - (a.createdMs ?? 0));
  const shown = orders.filter((o) => filter === 'ALL' ? true
    : filter === 'ACTIVE' ? !['CANCELLED', 'COMPLETED'].includes(o.status) : o.status === filter);
  const itemLabel = (it) => `${species[it.speciesId] ?? '?'}, ${sizes[it.sizeId] ?? '?'}`;

  el.innerHTML = `
    <h1>Pesanan & Jualan</h1>
    <div class="card">
      <h2>Pesanan baharu</h2>
      ${customers.length ? '' : '<div class="msg err">Belum ada pelanggan. Tambah di menu Pelanggan dahulu.</div>'}
      <form id="no">
        <label for="c">Pelanggan</label><select id="c" required><option value="">Pilih...</option>${customers.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
        <label for="d">Tarikh penghantaran diminta</label><input id="d" type="date" min="${todayStr()}" required>
        <label for="a">Destinasi / alamat</label><input id="a" maxlength="300">
        <h2>Ikan dipesan</h2>
        <div id="rows"></div>
        <p><button type="button" id="add" class="secondary">+ Tambah baris ikan</button></p>
        <label for="r">Catatan (pilihan)</label><input id="r" maxlength="300">
        <p><button type="submit">Simpan pesanan</button></p>
      </form><div id="nm"></div>
    </div>
    <div id="panel"></div>
    <div class="card"><h2>Senarai pesanan</h2>
      <label for="fl">Papar</label>
      <select id="fl">
        <option value="ACTIVE"${filter === 'ACTIVE' ? ' selected' : ''}>Aktif</option>
        <option value="ALL"${filter === 'ALL' ? ' selected' : ''}>Semua</option>
        ${Object.entries(STATUS_LABEL).map(([k, v]) => `<option value="${k}"${filter === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}
      </select>
      ${shown.length ? `<div class="list">${shown.map((o) => `
        <button type="button" class="row" data-id="${esc(o.id)}"${o.id === selectedId ? ' aria-pressed="true"' : ''}>
          <b>${esc(o.customerName)} <span class="tag ${esc(o.status)}">${esc(STATUS_LABEL[o.status] ?? o.status)}</span></b>
          <small>Hantar: ${esc(o.requestedDeliveryDate)} | ${esc(o.itemCount)} baris</small>
        </button>`).join('')}</div>` : '<p class="muted">Tiada pesanan.</p>'}
    </div>`;

  // ---- borang pesanan baharu ----
  const form = el.querySelector('#no');
  const rows = form.querySelector('#rows');
  const refreshRow = (row) => {
    const sp = row.querySelector('.sp').value; const sz = row.querySelector('.sz').value;
    const info = row.querySelector('.info');
    if (!sp || !sz) { info.textContent = ''; return; }
    const stock = availableStock(batches, sp, sz);
    const customerId = form.c.value;
    const price = customerId ? findPrice(prices, { customerId, speciesId: sp, sizeId: sz, date: todayStr() }) : null;
    const stockTxt = stock.qty ? `Stok: ${stock.qty} ekor (${stock.cages.join(', ')})` : 'Tiada stok aktif untuk spesies dan saiz ini';
    const priceTxt = !customerId ? 'Pilih pelanggan untuk lihat harga'
      : price ? `Harga: ${formatRM(price.priceSen)}/kg` : 'TIADA HARGA untuk pelanggan ini (tetapkan di menu Pelanggan)';
    info.textContent = `${priceTxt} | ${stockTxt}`;
  };
  const addRow = () => {
    const row = document.createElement('div');
    row.className = 'card itemrow';
    row.innerHTML = `
      <label>Spesies</label><select class="sp"><option value="">Pilih...</option>${opt(species)}</select>
      <label>Saiz</label><select class="sz"><option value="">Pilih...</option>${opt(sizes)}</select>
      <label>Bilangan (ekor, pilihan jika ada berat)</label><input class="qty" inputmode="numeric">
      <label>Berat (kg, pilihan jika ada ekor)</label><input class="wt" inputmode="decimal" placeholder="contoh 50.5">
      <p class="info muted" aria-live="polite"></p>
      <button type="button" class="secondary rm">Buang baris</button>`;
    row.querySelectorAll('.sp,.sz').forEach((s) => s.addEventListener('change', () => refreshRow(row)));
    row.querySelector('.rm').addEventListener('click', () => { if (rows.children.length > 1) row.remove(); });
    rows.appendChild(row);
  };
  addRow();
  form.querySelector('#add').addEventListener('click', addRow);
  form.c.addEventListener('change', () => {
    const c = customers.find((x) => x.id === form.c.value);
    if (c && !form.a.value) form.a.value = c.address ?? '';
    rows.querySelectorAll('.itemrow').forEach(refreshRow);
  });
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = form.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const items = [...rows.querySelectorAll('.itemrow')].map((r) => {
        const q = r.querySelector('.qty').value.trim();
        const w = r.querySelector('.wt').value.trim();
        const g = w === '' ? null : parseKg(w);
        if (w !== '' && g === null) throw new Error('Berat tidak sah. Guna format seperti 50.5 (maksimum 3 tempat perpuluhan).');
        return { speciesId: r.querySelector('.sp').value, sizeId: r.querySelector('.sz').value,
          requestedQty: q === '' ? null : Number(q), requestedWeightG: g };
      });
      const c = customers.find((x) => x.id === form.c.value);
      const id = await createOrder({ customerId: form.c.value, customerName: c?.name ?? '',
        requestedDeliveryDate: form.d.value, deliveryAddress: form.a.value, remarks: form.r.value, items });
      render(el, id, filter);
    } catch (e) { note(el.querySelector('#nm'), e.message); btn.disabled = false; }
  });

  el.querySelector('#fl').addEventListener('change', (ev) => render(el, null, ev.target.value));
  el.querySelectorAll('.row').forEach((b) => b.addEventListener('click', () => render(el, b.dataset.id, filter)));

  if (selectedId) {
    const o = orders.find((x) => x.id === selectedId);
    if (o) await showOrder(el.querySelector('#panel'), o, itemLabel, () => render(el, selectedId, filter));
  }
}

async function showOrder(panel, o, itemLabel, reload) {
  const items = await listItems(o.id);
  const qtyTxt = (it) => [it.requestedQty != null ? `${it.requestedQty} ekor` : '',
    it.requestedWeightG != null ? formatKg(it.requestedWeightG) : ''].filter(Boolean).join(' / ');
  const priceTxt = (it) => it.priceSenPerKgSnapshot != null
    ? `${formatRM(it.priceSenPerKgSnapshot)}/kg (dikunci ${it.priceDate ?? ''})` : 'harga belum dikunci';
  const hist = (o.statusHistory ?? []);

  panel.innerHTML = `<div class="card">
    <h2>${esc(o.customerName)} <span class="tag ${esc(o.status)}">${esc(STATUS_LABEL[o.status] ?? o.status)}</span></h2>
    <p class="muted">Hantar: ${esc(o.requestedDeliveryDate)}${o.deliveryAddress ? ' | ' + esc(o.deliveryAddress) : ''}${o.remarks ? ' | ' + esc(o.remarks) : ''}</p>
    <h2>Ikan dipesan</h2>
    <ul>${items.map((it) => `<li>${esc(itemLabel(it))}: ${esc(qtyTxt(it))} <span class="muted">(${esc(priceTxt(it))})</span></li>`).join('')}</ul>
    <div id="om"></div>
    <p>
      ${o.status === 'PENDING' ? '<button id="ok">Sahkan pesanan (kunci harga)</button>' : ''}
      ${['PENDING', 'CONFIRMED'].includes(o.status) ? '<button id="cancelBtn" class="secondary">Batalkan pesanan</button>' : ''}
    </p>
    <h2>Sejarah</h2>
    <ul>${hist.map((h) => `<li>${esc(fmtMs(h.atMs))}: ${esc(STATUS_LABEL[h.status] ?? h.status)} (${esc(h.by)})${h.note ? ' - ' + esc(h.note) : ''}</li>`).join('')}</ul>
  </div>`;
  const msgBox = panel.querySelector('#om');
  panel.querySelector('#ok')?.addEventListener('click', async (ev) => {
    if (!confirm('Sahkan pesanan ini? Harga semasa akan dikunci.')) return;
    ev.target.disabled = true;
    try { await confirmOrder(o.id, itemLabel); reload(); }
    catch (e) { note(msgBox, e.message); ev.target.disabled = false; }
  });
  panel.querySelector('#cancelBtn')?.addEventListener('click', async () => {
    const reason = prompt('Sebab pembatalan (wajib):');
    if (reason === null) return;
    try { await cancelOrder(o.id, reason); reload(); }
    catch (e) { note(msgBox, e.message); }
  });
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
