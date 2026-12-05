import { db } from '../firebase.js';
import { collection, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc } from '../app.js';
import { formatRM, formatKg } from '../money.js';
import { todayStr } from '../orders.js';
import { PAY_STATUS_LABEL } from '../delivery.js';
import { periodRange, inRange, estimateProfit, groupSum, salesLines, toCsv, senPlain } from '../reports.js';

const load = async (c) => (await getDocs(collection(db, c))).docs.map((d) => ({ id: d.id, ...d.data() }));
const KIND = { day: 'Harian', month: 'Bulanan', year: 'Tahunan' };

function download(name, rows) {
  const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function render(el, kind = 'month', anchor = todayStr()) {
  const [invoices, species, sizes, purchases, expenses, wpays] =
    await Promise.all(['invoices', 'fishSpecies', 'sizeCategories', 'purchases', 'expenses', 'workerPayments'].map(load));
  const names = { species: Object.fromEntries(species.map((s) => [s.id, s.name])), sizes: Object.fromEntries(sizes.map((s) => [s.id, s.name])) };
  const { from, to } = periodRange(kind, anchor);
  const lines = salesLines(invoices, from, to, names);
  const inv = invoices.filter((i) => inRange(i.invoiceDate, from, to));
  const salesSen = inv.reduce((n, i) => n + i.finalSen, 0);
  const pur = purchases.filter((p) => inRange(p.date, from, to));
  const exp = expenses.filter((x) => inRange(x.date, from, to));
  const wp = wpays.filter((w) => inRange(`${w.month}-01`, from, to));
  const est = estimateProfit({
    salesSen, purchasesSen: pur.reduce((n, p) => n + p.totalSen, 0),
    expensesSen: exp.reduce((n, x) => n + x.amountSen, 0), workerSen: wp.reduce((n, w) => n + w.totalSen, 0),
  });
  const byCust = groupSum(inv, (i) => i.customerName, (i) => i.finalSen);
  const byFish = groupSum(lines, (l) => `${l.species} | ${l.size}`, (l) => l.finalSen);
  const open = invoices.filter((i) => i.paymentStatus !== 'PAID').sort((a, b) => a.invoiceDate.localeCompare(b.invoiceDate));
  const deadG = lines.reduce((n, l) => n + l.deadG, 0);
  const deadSen = lines.reduce((n, l) => n + l.deductionSen, 0);

  el.innerHTML = `
    <h1>Laporan</h1>
    <div class="card noprint">
      <label for="k">Jenis</label><select id="k">${Object.entries(KIND).map(([k, v]) => `<option value="${k}"${k === kind ? ' selected' : ''}>${v}</option>`).join('')}</select>
      <label for="a">Tarikh dalam tempoh</label><input id="a" type="date" value="${esc(anchor)}">
      <p><button type="button" id="go">Papar</button> <button type="button" id="print" class="secondary">Cetak / simpan PDF</button></p></div>
    <p>Tempoh: <b>${esc(from)}</b> hingga <b>${esc(to)}</b></p>

    <div class="card"><h2>Anggaran untung</h2>
      <p>Jualan dibil: ${esc(formatRM(est.salesSen))}</p>
      <p>Kos: pembelian ${esc(formatRM(pur.reduce((n, p) => n + p.totalSen, 0)))} + perbelanjaan ${esc(formatRM(exp.reduce((n, x) => n + x.amountSen, 0)))} + gaji pekerja ${esc(formatRM(wp.reduce((n, w) => n + w.totalSen, 0)))} = ${esc(formatRM(est.costSen))}</p>
      <p><b>Anggaran untung: ${esc(formatRM(est.profitSen))}</b></p>
      <p class="muted">Anggaran sahaja: hanya rekod yang dimasukkan dikira, dan pembelian dikira sebagai kos serta-merta (bukan nilai stok). Sila semak dengan pemilik.</p></div>

    <div class="card"><h2>Jualan</h2>
      <p>${inv.length} bil | ${esc(formatRM(salesSen))}</p>
      ${lines.length ? `<div style="overflow-x:auto"><table><thead><tr><th>Tarikh</th><th>Bil</th><th>Pelanggan</th><th>Ikan</th><th>Muatan</th><th>Mati</th><th>Boleh bil</th><th>Harga/kg</th><th>Jumlah</th></tr></thead><tbody>
        ${lines.map((l) => `<tr><td>${esc(l.date)}</td><td>${esc(l.invoice)}</td><td>${esc(l.customer)}</td><td>${esc(l.species)} ${esc(l.size)}</td><td>${esc(formatKg(l.loadingG))}</td><td>${esc(formatKg(l.deadG))}</td><td>${esc(formatKg(l.billableG))}</td><td>${esc(formatRM(l.priceSenPerKg))}</td><td>${esc(formatRM(l.finalSen))}</td></tr>`).join('')}
      </tbody></table></div>` : '<p class="muted">Tiada jualan dalam tempoh ini.</p>'}
      <p class="noprint"><button type="button" id="csvSales" class="secondary">Muat turun Excel (jualan)</button></p>
      <h2>Mengikut pelanggan</h2>${byCust.map((c) => `<div class="row"><b>${esc(c.key)}</b><small>${c.count} bil | ${esc(formatRM(c.sen))}</small></div>`).join('') || '<p class="muted">Tiada.</p>'}
      <h2>Mengikut spesies dan saiz</h2>${byFish.map((c) => `<div class="row"><b>${esc(c.key)}</b><small>${esc(formatRM(c.sen))}</small></div>`).join('') || '<p class="muted">Tiada.</p>'}
      <h2>Ikan mati</h2><p>${esc(formatKg(deadG))} | Potongan ${esc(formatRM(deadSen))}</p></div>

    <div class="card"><h2>Bil belum selesai (semua tarikh)</h2>
      ${open.map((i) => `<div class="row"><b>${esc(i.invoiceNumber)} | ${esc(i.customerName)} <span class="tag ${esc(i.paymentStatus)}">${esc(PAY_STATUS_LABEL[i.paymentStatus])}</span></b><small>${esc(i.invoiceDate)} | Bil ${esc(formatRM(i.finalSen))} | Baki ${esc(formatRM(i.finalSen - i.paidSen))}</small></div>`).join('') || '<p class="muted">Semua bil telah dijelaskan.</p>'}
      <p class="noprint"><button type="button" id="csvOpen" class="secondary">Muat turun Excel (belum selesai)</button></p></div>

    <div class="card"><h2>Pembelian dan perbelanjaan</h2>
      ${pur.map((p) => `<div class="row"><b>${esc(p.date)} | Pembelian ${esc(p.supplierName || '')} | ${esc(formatRM(p.totalSen))}</b><small>Baki hutang ${esc(formatRM(p.totalSen - p.paidSen))}</small></div>`).join('')}
      ${exp.map((x) => `<div class="row"><b>${esc(x.date)} | ${esc(x.categoryName)} | ${esc(formatRM(x.amountSen))}</b><small>${esc(x.description)}</small></div>`).join('')}
      ${pur.length + exp.length ? '' : '<p class="muted">Tiada rekod.</p>'}
      <p class="noprint"><button type="button" id="csvCost" class="secondary">Muat turun Excel (kos)</button></p></div>`;

  const go = () => render(el, el.querySelector('#k').value, el.querySelector('#a').value || todayStr());
  el.querySelector('#go').addEventListener('click', go);
  el.querySelector('#print').addEventListener('click', () => window.print());
  el.querySelector('#csvSales').addEventListener('click', () => download(`jualan-${from}-${to}.csv`, [
    ['Tarikh', 'Bil', 'Pelanggan', 'Spesies', 'Saiz', 'Kolam', 'Muatan (g)', 'Mati (g)', 'Boleh bil (g)', 'Harga/kg (RM)', 'Potongan (RM)', 'Jumlah (RM)'],
    ...lines.map((l) => [l.date, l.invoice, l.customer, l.species, l.size, l.cage, l.loadingG, l.deadG, l.billableG,
      senPlain(l.priceSenPerKg), senPlain(l.deductionSen), senPlain(l.finalSen)])]));
  el.querySelector('#csvOpen').addEventListener('click', () => download('bil-belum-selesai.csv', [
    ['Bil', 'Tarikh', 'Pelanggan', 'Jumlah bil (RM)', 'Dibayar (RM)', 'Baki (RM)', 'Status'],
    ...open.map((i) => [i.invoiceNumber, i.invoiceDate, i.customerName, senPlain(i.finalSen), senPlain(i.paidSen),
      senPlain(i.finalSen - i.paidSen), PAY_STATUS_LABEL[i.paymentStatus]])]));
  el.querySelector('#csvCost').addEventListener('click', () => download(`kos-${from}-${to}.csv`, [
    ['Jenis', 'Tarikh', 'Butiran', 'Jumlah (RM)'],
    ...pur.map((p) => ['Pembelian', p.date, p.supplierName || '', senPlain(p.totalSen)]),
    ...exp.map((x) => ['Perbelanjaan', x.date, `${x.categoryName}: ${x.description}`, senPlain(x.amountSen)]),
    ...wp.map((w) => ['Gaji pekerja', `${w.month}-01`, w.workerName, senPlain(w.totalSen)])]));
}
