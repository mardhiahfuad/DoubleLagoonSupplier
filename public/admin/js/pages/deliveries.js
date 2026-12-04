import { db } from '../firebase.js';
import { collection, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc } from '../app.js';
import { createDelivery, finalizeDelivery, listDeliveryItems } from '../deliveryops.js';
import { computeInvoice } from '../delivery.js';
import { parseKg, formatKg, formatRM } from '../money.js';
import { todayStr, STATUS_LABEL } from '../orders.js';

const VEHICLE_TYPE = { HILUX: 'Hilux', LORRY: 'Lori' };
const note = (box, text, ok = false) => {
  box.innerHTML = `<div class="msg ${ok ? 'ok' : 'err'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</div>`;
};

export async function render(el, sel = {}) {
  const [oSnap, dSnap, vSnap, wSnap, spSnap, szSnap] = await Promise.all([
    getDocs(collection(db, 'salesOrders')), getDocs(collection(db, 'deliveries')),
    getDocs(collection(db, 'vehicles')), getDocs(collection(db, 'workers')),
    getDocs(collection(db, 'fishSpecies')), getDocs(collection(db, 'sizeCategories')),
  ]);
  const rows = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
  const toMap = (s) => Object.fromEntries(s.docs.map((d) => [d.id, d.data().name]));
  const species = toMap(spSnap);
  const sizes = toMap(szSnap);
  const vehicles = rows(vSnap).filter((v) => v.isActive !== false);
  const workers = rows(wSnap).filter((w) => w.isActive !== false);
  const ready = rows(oSnap).filter((o) => o.status === 'HARVESTED')
    .sort((a, b) => (a.requestedDeliveryDate ?? '').localeCompare(b.requestedDeliveryDate ?? ''));
  const deliveries = rows(dSnap).sort((a, b) => b.createdMs - a.createdMs);
  const inTransit = deliveries.filter((d) => d.status === 'IN_TRANSIT');
  const done = deliveries.filter((d) => d.status === 'DELIVERED').slice(0, 10);
  const lbl = (x) => `${species[x.speciesId] ?? '?'}, ${sizes[x.sizeId] ?? '?'}`;

  const list = (arr, kind, text) => arr.length ? `<div class="list">${arr.map((x) => `
    <button type="button" class="row" data-kind="${kind}" data-id="${esc(x.id)}"${(sel.orderId === x.id || sel.deliveryId === x.id) ? ' aria-pressed="true"' : ''}>
      <b>${esc(x.customerName)}</b><small>${text(x)}</small></button>`).join('')}</div>` : '<p class="muted">Tiada.</p>';

  el.innerHTML = `
    <h1>Penghantaran</h1>
    <div id="panel"></div>
    <div class="card"><h2>Sedia dihantar (sudah dituai)</h2>
      ${list(ready, 'order', (o) => `Hantar: ${esc(o.requestedDeliveryDate)} | ${esc(STATUS_LABEL[o.status])}`)}</div>
    <div class="card"><h2>Dalam perjalanan</h2>
      ${list(inTransit, 'delivery', (d) => `${esc(d.deliveryDate)} | ${esc(d.vehicleLabel)} | ${esc(d.driverName)}`)}</div>
    <div class="card"><h2>Siap dihantar (10 terkini)</h2>
      ${list(done, 'done', (d) => `${esc(d.deliveryDate)} | Bil ${esc(d.invoiceNumber ?? '-')} | ${esc(formatRM(d.finalSen ?? 0))}`)}</div>`;
  el.querySelectorAll('.row').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.kind === 'order') render(el, { orderId: b.dataset.id });
    else if (b.dataset.kind === 'delivery') render(el, { deliveryId: b.dataset.id });
    else location.hash = '#/bil';
  }));
  const panel = el.querySelector('#panel');

  // ---- rancang penghantaran ----
  if (sel.orderId) {
    const o = ready.find((x) => x.id === sel.orderId);
    if (!o) return;
    if (!vehicles.length || !workers.length) {
      panel.innerHTML = `<div class="card"><div class="msg err">Tambah sekurang-kurangnya satu kenderaan dan seorang pemandu di <a href="#/tetapan">Tetapan</a> dahulu.</div></div>`;
      return;
    }
    panel.innerHTML = `<div class="card"><h2>Hantar kepada ${esc(o.customerName)}</h2>
      <form id="pf">
        <label for="v">Kenderaan</label>
        <select id="v" required>${vehicles.map((v) => `<option value="${esc(v.id)}">${esc(v.registration)} (${esc(VEHICLE_TYPE[v.type] ?? v.type ?? '')})</option>`).join('')}</select>
        <label for="w">Pemandu</label>
        <select id="w" required>${workers.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join('')}</select>
        <label for="d">Tarikh penghantaran</label><input id="d" type="date" value="${esc(todayStr())}" required>
        <label for="t">Destinasi</label><input id="t" value="${esc(o.deliveryAddress ?? '')}" maxlength="300">
        <p><button type="submit">Bertolak (mula penghantaran)</button></p>
      </form><div id="pm"></div></div>`;
    const f = panel.querySelector('#pf');
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const btn = f.querySelector('button'); btn.disabled = true;
      try {
        const v = vehicles.find((x) => x.id === f.v.value);
        const w = workers.find((x) => x.id === f.w.value);
        const id = await createDelivery({ orderId: o.id, vehicleId: v.id, vehicleLabel: v.registration,
          driverId: w.id, driverName: w.name, date: f.d.value, destination: f.t.value });
        render(el, { deliveryId: id });
      } catch (e) { note(panel.querySelector('#pm'), e.message); btn.disabled = false; }
    });
    return;
  }

  // ---- rekod ikan mati dan muktamadkan ----
  if (sel.deliveryId) {
    const d = inTransit.find((x) => x.id === sel.deliveryId);
    if (!d) return;
    const items = await listDeliveryItems(d.id);
    panel.innerHTML = `<div class="card"><h2>${esc(d.customerName)}: rekod di destinasi</h2>
      <p class="muted">${esc(d.vehicleLabel)} | ${esc(d.driverName)} | ${esc(d.destination)}</p>
      <p>Berat muatan ialah asas bil. Masukkan berat ikan mati sahaja jika ada (0 jika tiada).</p>
      <form id="ff">
        ${items.map((it, i) => `<div class="card itemrow" data-i="${i}">
          <b>${esc(lbl(it))} (kolam ${esc(it.cageCode)})</b>
          <p class="muted">Muatan: ${esc(formatKg(it.loadingG))} | Harga: ${esc(formatRM(it.priceSenPerKg))}/kg</p>
          <label>Ikan mati (ekor, pilihan)</label><input class="dq" inputmode="numeric">
          <label>Berat ikan mati (kg)</label><input class="dw" inputmode="decimal" value="0">
          <p class="calc" aria-live="polite"></p></div>`).join('')}
        <div class="card"><b>Jumlah bil: <span id="tot">-</span></b><p class="muted" id="sub"></p></div>
        <p><button type="submit">Muktamadkan dan jana bil</button></p>
      </form><div id="fm"></div></div>`;
    const f = panel.querySelector('#ff');
    const read = () => [...f.querySelectorAll('.itemrow')].map((r) => {
      const w = r.querySelector('.dw').value.trim() || '0';
      const g = parseKg(w);
      if (g === null) throw new Error('Berat ikan mati tidak sah. Guna format seperti 2.5.');
      const q = r.querySelector('.dq').value.trim();
      return { itemId: items[Number(r.dataset.i)].id, deadG: g, deadQty: q === '' ? null : Number(q) };
    });
    const preview = () => {
      const rowsEl = [...f.querySelectorAll('.itemrow')];
      rowsEl.forEach((r) => { r.querySelector('.calc').textContent = ''; });
      try {
        const inputs = read();
        const calc = computeInvoice(items, inputs);
        calc.lines.forEach((l, i) => {
          rowsEl[i].querySelector('.calc').textContent =
            `Boleh bil ${formatKg(l.billableG)} | Potongan ${formatRM(l.deductionSen)} | Bil ${formatRM(l.finalSen)}`;
        });
        f.querySelector('#tot').textContent = formatRM(calc.totals.finalSen);
        f.querySelector('#sub').textContent =
          `Muatan ${formatKg(calc.totals.loadingG)} - mati ${formatKg(calc.totals.deadG)} = ${formatKg(calc.totals.billableG)}`;
        panel.querySelector('#fm').innerHTML = '';
        return inputs;
      } catch (e) {
        f.querySelector('#tot').textContent = '-';
        f.querySelector('#sub').textContent = '';
        note(panel.querySelector('#fm'), e.message);
        return null;
      }
    };
    f.addEventListener('input', preview);
    preview();
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const inputs = preview();
      if (!inputs) return;
      if (!confirm('Muktamadkan penghantaran dan jana bil? Bil tidak boleh diubah selepas ini.')) return;
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        await finalizeDelivery({ deliveryId: d.id, inputs });
        location.hash = '#/bil';
      } catch (e) { note(panel.querySelector('#fm'), e.message); btn.disabled = false; }
    });
  }
}
