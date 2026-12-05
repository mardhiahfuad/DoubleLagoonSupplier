// Bil bercetak gaya kertas (kepala, kotak jenis bayaran, jadual Banyak/Perkara/Harga/Jumlah). Logik tulen, boleh diuji.
import { formatRM, formatKg } from './money.js';

/** "2025-09-27" -> "27/9/2025" */
export function billDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  return m ? `${Number(m[3])}/${Number(m[2])}/${m[1]}` : String(iso ?? '');
}

/** Nombor wang tanpa "RM": 1690000 -> "16,900.00" */
export const num = (sen) => formatRM(sen).replace('RM', '');

/** Label kotak jenis bayaran. pays = rekod bayaran bagi bil itu. */
export function payBoxLabel(inv, pays) {
  if (inv.paymentStatus === 'PAID') {
    const methods = new Set(pays.map((p) => p.method));
    if (methods.size === 1 && methods.has('CASH')) return 'TUNAI';
    if (methods.size >= 1 && !methods.has('CASH')) return 'PINDAHAN';
    return 'TUNAI/PINDAHAN';
  }
  return inv.paymentStatus === 'PARTIAL' ? 'SEPARA' : 'KREDIT';
}

/** Baris jadual: Banyak (kg dan ekor jika ada), Perkara, Harga/Unit, Jumlah. */
export function billRows(inv, species, sizes) {
  return inv.lines.map((l) => {
    const qty = `${formatKg(l.billableG)}${Number.isInteger(l.harvestQty) ? ` (${l.harvestQty - (l.deadQty ?? 0)} e)` : ''}`;
    const fish = `${species[l.speciesId] ?? '?'} ${sizes[l.sizeId] ?? ''}`.trim().toUpperCase();
    const note = l.deadG > 0 ? `Muatan ${formatKg(l.loadingG)}, ikan mati ${formatKg(l.deadG)} ditolak` : '';
    return { qty, fish, note, price: num(l.priceSenPerKg), amount: num(l.finalSen) };
  });
}

/** HTML penuh. esc = fungsi pelepasan HTML. */
export function billSheetHtml({ inv, pays, species, sizes, header, esc }) {
  const rows = billRows(inv, species, sizes);
  const owing = inv.finalSen - inv.paidSen;
  return `<div class="bill-sheet">
    <div class="bs-top">
      <div><div class="bs-name">${esc(header.name)}</div>
        ${header.owner ? `<div>${esc(header.owner)}</div>` : ''}
        <div>${esc(header.address)}</div>${header.tel ? `<div>Tel : ${esc(header.tel)}</div>` : ''}</div>
      <div class="bs-boxes"><span>${esc(payBoxLabel(inv, pays))}</span><span>INVOICE</span></div>
    </div>
    <div class="bs-meta">
      <div>Kepada: ${esc(inv.customerName)}${inv.destination ? `<br>${esc(inv.destination)}` : ''}</div>
      <div class="r">No.: ${esc(inv.invoiceNumber)}<br>Tarikh: ${esc(billDate(inv.invoiceDate))}</div>
    </div>
    <table class="bs-table">
      <thead><tr><th>Banyak</th><th>Perkara</th><th class="r">Harga/Unit</th><th class="r">Jumlah</th></tr></thead>
      <tbody>
        ${rows.map((r) => `<tr><td>${esc(r.qty)}</td><td>${esc(r.fish)}${r.note ? `<div class="bs-note">${esc(r.note)}</div>` : ''}</td><td class="r">${esc(r.price)}</td><td class="r">${esc(r.amount)}</td></tr>`).join('')}
        <tr class="fill"><td></td><td></td><td></td><td></td></tr>
      </tbody>
      <tfoot><tr><td colspan="3"><b>Jumlah RM</b></td><td class="r"><b>${esc(num(inv.finalSen))}</b></td></tr>
        ${owing > 0 ? `<tr><td colspan="3">Dibayar</td><td class="r">${esc(num(inv.paidSen))}</td></tr>
        <tr><td colspan="3"><b>Baki RM</b></td><td class="r"><b>${esc(num(owing))}</b></td></tr>` : ''}</tfoot>
    </table>
    <div class="bs-sign"><div>Tandatangan &amp; Cop Penerima</div><div>${esc(header.signer ?? '')}</div></div>
  </div>`;
}
