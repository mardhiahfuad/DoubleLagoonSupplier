import { db } from '../firebase.js';
import { collection, getDocs, query, where } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc } from '../app.js';
import { listItems } from '../orderops.js';
import { recordHarvest } from '../harvestops.js';
import { STATUS_LABEL, todayStr } from '../orders.js';
import { parseKg, formatKg } from '../money.js';

const note = (box, text, ok = false) => {
  box.innerHTML = `<div class="msg ${ok ? 'ok' : 'err'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</div>`;
};

export async function render(el, orderId = null, itemId = null) {
  const [oSnap, spSnap, szSnap, bSnap] = await Promise.all([
    getDocs(collection(db, 'salesOrders')),
    getDocs(collection(db, 'fishSpecies')),
    getDocs(collection(db, 'sizeCategories')),
    getDocs(query(collection(db, 'fishBatches'), where('status', '==', 'ACTIVE'))),
  ]);
  const toMap = (s) => Object.fromEntries(s.docs.map((d) => [d.id, d.data().name]));
  const species = toMap(spSnap);
  const sizes = toMap(szSnap);
  const batches = bSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  const orders = oSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((o) => ['CONFIRMED', 'HARVESTED'].includes(o.status))
    .sort((a, b) => (a.requestedDeliveryDate ?? '').localeCompare(b.requestedDeliveryDate ?? ''));
  const label = (it) => `${species[it.speciesId] ?? '?'}, ${sizes[it.sizeId] ?? '?'}`;

  el.innerHTML = `
    <h1>Tuaian</h1>
    <p class="muted">Pilih pesanan yang sudah disahkan, kemudian rekod ikan yang dituai dari kolam.</p>
    <div id="panel"></div>
    <div class="card"><h2>Pesanan untuk dituai</h2>
      ${orders.length ? `<div class="list">${orders.map((o) => `
        <button type="button" class="row" data-id="${esc(o.id)}"${o.id === orderId ? ' aria-pressed="true"' : ''}>
          <b>${esc(o.customerName)} <span class="tag ${esc(o.status)}">${esc(STATUS_LABEL[o.status])}</span></b>
          <small>Hantar: ${esc(o.requestedDeliveryDate)} | ${esc(o.itemCount)} baris</small>
        </button>`).join('')}</div>` : '<p class="muted">Tiada pesanan yang disahkan. Sahkan pesanan di menu Pesanan dahulu.</p>'}
    </div>`;
  el.querySelectorAll('.row').forEach((b) => b.addEventListener('click', () => render(el, b.dataset.id, null)));

  if (!orderId) return;
  const order = orders.find((o) => o.id === orderId);
  if (!order) return;
  const panel = el.querySelector('#panel');
  const items = await listItems(orderId);
  const hSnap = await getDocs(query(collection(db, 'harvests'), where('orderId', '==', orderId)));
  const harvests = hSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.createdMs - b.createdMs);
  const sums = (id) => harvests.filter((h) => h.orderItemId === id)
    .reduce((s, h) => ({ qty: s.qty + h.quantity, g: s.g + h.loadingWeightG }), { qty: 0, g: 0 });
  const reload = (iid = null) => render(el, orderId, iid);

  panel.innerHTML = `<div class="card">
    <h2>${esc(order.customerName)} <span class="tag ${esc(order.status)}">${esc(STATUS_LABEL[order.status])}</span></h2>
    <p class="muted">Hantar: ${esc(order.requestedDeliveryDate)}${order.deliveryAddress ? ' | ' + esc(order.deliveryAddress) : ''}</p>
    <div class="list">${items.map((it) => {
      const s = sums(it.id);
      const want = [it.requestedQty != null ? `${it.requestedQty} ekor` : '', it.requestedWeightG != null ? formatKg(it.requestedWeightG) : ''].filter(Boolean).join(' / ');
      return `<button type="button" class="row" data-item="${esc(it.id)}"${it.harvestComplete ? ' disabled' : ''}${it.id === itemId ? ' aria-pressed="true"' : ''}>
        <b>${esc(label(it))} ${it.harvestComplete ? '<span class="tag DELIVERED">Siap dituai</span>' : '<span class="tag PENDING">Belum siap</span>'}</b>
        <small>Dipesan: ${esc(want)} | Dituai setakat ini: ${esc(s.qty)} ekor, ${esc(formatKg(s.g))}</small></button>`;
    }).join('')}</div>
    <div id="form"></div>
    <h2>Rekod tuaian</h2>
    ${harvests.length ? `<ul>${harvests.map((h) => `<li>${esc(h.harvestDate)}: kolam ${esc(h.cageCode)}, ${esc(species[h.speciesId] ?? '?')} ${esc(sizes[h.sizeId] ?? '?')}, ${esc(h.quantity)} ekor, muatan ${esc(formatKg(h.loadingWeightG))}</li>`).join('')}</ul>` : '<p class="muted">Belum ada tuaian.</p>'}
  </div>`;
  panel.querySelectorAll('[data-item]').forEach((b) => b.addEventListener('click', () => reload(b.dataset.item)));

  const it = items.find((x) => x.id === itemId);
  if (it && !it.harvestComplete && order.status === 'CONFIRMED') {
    const matching = batches.filter((b) => b.speciesId === it.speciesId && b.sizeId === it.sizeId && b.currentQty > 0)
      .sort((a, b) => a.cageCode.localeCompare(b.cageCode));
    const box = panel.querySelector('#form');
    if (!matching.length) {
      box.innerHTML = `<div class="msg err">Tiada kolam aktif dengan ${esc(label(it))} yang ada stok.</div>`;
    } else {
      box.innerHTML = `<h2>Tuai: ${esc(label(it))}</h2>
        <form id="hf">
          <label for="b">Kolam sumber</label>
          <select id="b" required>${matching.map((b) => `<option value="${esc(b.id)}">${esc(b.cageCode)}: ${esc(b.currentQty)} ekor</option>`).join('')}</select>
          <label for="q">Bilangan ikan dituai (ekor)</label><input id="q" inputmode="numeric" required>
          <label for="w">Berat muatan sebelum bertolak (kg)</label><input id="w" inputmode="decimal" placeholder="contoh 95.5" required>
          <label for="d">Tarikh tuaian</label><input id="d" type="date" value="${todayStr()}" required>
          <label><input id="f" type="checkbox" checked style="width:auto;min-height:0"> Ini tuaian terakhir untuk baris ini</label>
          <p><button type="submit">Simpan tuaian</button></p>
        </form><div id="hm"></div>`;
      const f = box.querySelector('#hf');
      f.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const btn = f.querySelector('button'); btn.disabled = true;
        try {
          const g = parseKg(f.w.value);
          if (g === null) throw new Error('Berat tidak sah. Guna format seperti 95.5 (maksimum 3 tempat perpuluhan).');
          await recordHarvest({ orderId, itemId: it.id, itemIds: items.map((x) => x.id), batchId: f.b.value,
            qty: Number(f.q.value.trim()), loadingG: g, isFinal: f.f.checked, date: f.d.value });
          reload(null);
        } catch (e) { note(box.querySelector('#hm'), e.message); btn.disabled = false; }
      });
    }
  }
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
