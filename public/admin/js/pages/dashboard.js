import { db } from '../firebase.js';
import { collection, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc } from '../app.js';
import { formatRM, formatKg } from '../money.js';
import { todayStr, STATUS_LABEL } from '../orders.js';
import { periodRange, inRange, estimateProfit, groupSum } from '../reports.js';

const load = async (c) => (await getDocs(collection(db, c))).docs.map((d) => ({ id: d.id, ...d.data() }));

export async function render(el) {
  const [cages, batches, species, sizes, invoices, orders, harvests, deliveries, purchases, expenses, wpays, enquiries] =
    await Promise.all(['cages', 'fishBatches', 'fishSpecies', 'sizeCategories', 'invoices', 'salesOrders', 'harvests',
      'deliveries', 'purchases', 'expenses', 'workerPayments', 'enquiries'].map(load));
  const sp = Object.fromEntries(species.map((s) => [s.id, s.name]));
  const sz = Object.fromEntries(sizes.map((s) => [s.id, s.name]));
  const today = todayStr();
  const { from, to } = periodRange('month', today);
  const month = today.slice(0, 7);

  const sales = invoices.filter((i) => inRange(i.invoiceDate, from, to));
  const salesSen = sales.reduce((n, i) => n + i.finalSen, 0);
  const sum = (rows, k) => rows.filter((r) => inRange(r.date, from, to)).reduce((n, r) => n + r[k], 0);
  const est = estimateProfit({
    salesSen, purchasesSen: sum(purchases, 'totalSen'), expensesSen: sum(expenses, 'amountSen'),
    workerSen: wpays.filter((w) => w.month === month).reduce((n, w) => n + w.totalSen, 0),
  });
  const open = invoices.filter((i) => i.paymentStatus !== 'PAID');
  const owing = open.reduce((n, i) => n + i.finalSen - i.paidSen, 0);
  const count = (s) => cages.filter((c) => c.status === s).length;
  const active = batches.filter((b) => b.status === 'ACTIVE');
  const stock = groupSum(active, (b) => `${sp[b.speciesId] ?? '?'} | ${sz[b.sizeId] ?? '?'}`, (b) => b.currentQty);
  const deadG = sales.reduce((n, i) => n + (i.deadG ?? 0), 0);
  const deadSen = sales.reduce((n, i) => n + (i.deductionSen ?? 0), 0);
  const newEnq = enquiries.filter((e) => (e.status ?? 'BARU') === 'BARU').length;
  const recent = (rows) => rows.sort((a, b) => (b.createdMs ?? 0) - (a.createdMs ?? 0)).slice(0, 5);

  el.innerHTML = `
    <h1>Papan Pemuka</h1>
    <div class="card"><h2>Bulan ini (${esc(month)})</h2>
      <p>Jualan dibil: <b>${esc(formatRM(est.salesSen))}</b> | Kos direkod: <b>${esc(formatRM(est.costSen))}</b></p>
      <p>Anggaran untung: <b>${esc(formatRM(est.profitSen))}</b></p>
      <p class="muted">Ini anggaran sahaja. Ia hanya mengira rekod yang dimasukkan, dan pembelian dikira sebagai kos serta-merta.</p></div>
    <div class="card"><h2>Hutang pelanggan</h2>
      <p><b>${esc(formatRM(owing))}</b> daripada ${open.length} bil belum selesai.</p>
      <p><a href="#/bil">Lihat bil</a></p></div>
    <div class="card"><h2>Kolam</h2>
      <p>Berisi: <b>${count('OCCUPIED')}</b> | Kosong: <b>${count('AVAILABLE')}</b> | Penyelenggaraan: <b>${count('MAINTENANCE')}</b> | Jumlah: ${cages.length}</p>
      <h2>Anggaran stok ikan (ekor)</h2>
      ${stock.length ? stock.map((s) => `<div class="row"><b>${esc(s.key)}</b><small>${s.sen} ekor dalam ${s.count} kolam</small></div>`).join('') : '<p class="muted">Tiada batch aktif.</p>'}</div>
    <div class="card"><h2>Ikan mati bulan ini</h2>
      <p>${esc(formatKg(deadG))} | Potongan ${esc(formatRM(deadSen))}</p></div>
    <div class="card"><h2>Pertanyaan baru</h2><p><b>${newEnq}</b> <a href="#/pertanyaan">Buka</a></p></div>
    <div class="card"><h2>Terkini</h2>
      <h2>Pesanan</h2>${recent(orders).map((o) => `<div class="row"><b>${esc(o.customerName)} <span class="tag ${esc(o.status)}">${esc(STATUS_LABEL[o.status] ?? o.status)}</span></b><small>Dihantar pada ${esc(o.requestedDeliveryDate ?? '')}</small></div>`).join('') || '<p class="muted">Tiada.</p>'}
      <h2>Tuaian</h2>${recent(harvests).map((h) => `<div class="row"><b>${esc(h.harvestDate)} | ${esc(h.cageCode)} | ${esc(sp[h.speciesId] ?? '')}</b><small>${h.quantity} ekor, ${esc(formatKg(h.loadingWeightG))}</small></div>`).join('') || '<p class="muted">Tiada.</p>'}
      <h2>Penghantaran</h2>${recent(deliveries).map((d) => `<div class="row"><b>${esc(d.deliveryDate)} | ${esc(d.customerName)}</b><small>${esc(d.vehicleLabel)} | ${esc(d.driverName)}${d.invoiceNumber ? ' | ' + esc(d.invoiceNumber) : ''}</small></div>`).join('') || '<p class="muted">Tiada.</p>'}</div>`;
}
