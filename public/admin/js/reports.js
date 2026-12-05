// Logik tulen laporan: tempoh, jumlah, anggaran untung, eksport CSV (boleh dibuka dalam Excel).
import { isDate } from './pricing.js';

/** Tempoh: kind = 'day' | 'month' | 'year', anchor = YYYY-MM-DD. Pulangkan { from, to }. */
export function periodRange(kind, anchor) {
  if (!isDate(anchor)) throw new Error('Tarikh tidak sah.');
  const [y, m] = anchor.split('-');
  if (kind === 'day') return { from: anchor, to: anchor };
  if (kind === 'month') return { from: `${y}-${m}-01`, to: `${y}-${m}-31` }; // perbandingan rentetan, 31 selamat
  if (kind === 'year') return { from: `${y}-01-01`, to: `${y}-12-31` };
  throw new Error('Jenis tempoh tidak sah.');
}

export const inRange = (d, from, to) => isDate(d) && d >= from && d <= to;

/** Anggaran untung = jualan dibil - pembelian - perbelanjaan - gaji pekerja. Sentiasa anggaran. */
export function estimateProfit({ salesSen, purchasesSen, expensesSen, workerSen }) {
  const costSen = purchasesSen + expensesSen + workerSen;
  return { salesSen, costSen, profitSen: salesSen - costSen };
}

/** Kumpul jumlah mengikut kunci. rows -> [{ key, count, sen }] disusun menurun mengikut sen. */
export function groupSum(rows, keyFn, senFn) {
  const m = new Map();
  rows.forEach((r) => {
    const k = keyFn(r);
    const e = m.get(k) ?? { key: k, count: 0, sen: 0 };
    e.count += 1; e.sen += senFn(r);
    m.set(k, e);
  });
  return [...m.values()].sort((a, b) => b.sen - a.sen);
}

/** Baris jualan setiap baris invoice dalam tempoh (satu baris = satu spesies/saiz dalam satu bil). */
export function salesLines(invoices, from, to, names) {
  const out = [];
  invoices.filter((i) => inRange(i.invoiceDate, from, to)).forEach((i) => (i.lines ?? []).forEach((l) => out.push({
    date: i.invoiceDate, invoice: i.invoiceNumber, customer: i.customerName,
    species: names.species[l.speciesId] ?? '', size: names.sizes[l.sizeId] ?? '', cage: l.cageCode ?? '',
    loadingG: l.loadingG, deadG: l.deadG, billableG: l.billableG, priceSenPerKg: l.priceSenPerKg,
    deductionSen: l.deductionSen, finalSen: l.finalSen,
  })));
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.invoice.localeCompare(b.invoice));
}

/** Sel CSV selamat: petikan untuk koma/baris baharu, dan elak suntikan formula Excel (= + - @). */
export function csvCell(v) {
  let s = v === null || v === undefined ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** rows = array of arrays. BOM supaya Excel baca huruf Melayu dengan betul. */
export const toCsv = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

/** sen -> "1900.00" untuk eksport (nombor, bukan teks RM, supaya Excel boleh jumlahkan). */
export const senPlain = (sen) => {
  const neg = sen < 0; const a = Math.abs(sen);
  return `${neg ? '-' : ''}${Math.floor(a / 100)}.${String(a % 100).padStart(2, '0')}`;
};
