// Logik tulen untuk pembelian, perbelanjaan dan gaji pekerja. Wang = sen, kuantiti = milli-unit (integer).
import { parseDecimal } from './money.js';
import { isDate } from './pricing.js';

export const UNITS = { kg: 'kg', bag: 'guni', unit: 'unit', litre: 'liter', other: 'lain-lain' };
export const COST_METHODS = { CASH: 'Tunai', ONLINE_TRANSFER: 'Pindahan atas talian' };
export const WORKER_PAY_LABEL = { PAID: 'Sudah dibayar', UNPAID: 'Belum dibayar' };

export const parseQty = (s) => parseDecimal(s, 3); // "2.5" -> 2500
export const formatQty = (m) => {
  const rest = String(m % 1000).padStart(3, '0').replace(/0+$/, '');
  return `${Math.floor(m / 1000)}${rest ? '.' + rest : ''}`;
};

/** kuantiti (milli) x harga seunit (sen) -> sen, dibundarkan separuh ke atas */
export const subtotalSen = (qtyMilli, unitSen) => Math.floor((qtyMilli * unitSen + 500) / 1000);

/** lines: [{ item, qtyMilli, unit, unitSen }] -> baris lengkap dengan subtotal dan jumlah */
export function buildPurchase(lines) {
  if (!Array.isArray(lines) || !lines.length) throw new Error('Masukkan sekurang-kurangnya satu barang.');
  const out = lines.map((l, i) => {
    const item = String(l.item ?? '').trim();
    if (!item) throw new Error(`Barang ${i + 1}: nama barang diperlukan.`);
    if (!Number.isInteger(l.qtyMilli) || l.qtyMilli <= 0) throw new Error(`${item}: kuantiti mesti lebih daripada 0.`);
    if (!Number.isInteger(l.unitSen) || l.unitSen <= 0) throw new Error(`${item}: harga seunit mesti lebih daripada 0.`);
    if (!(l.unit in UNITS)) throw new Error(`${item}: unit tidak sah.`);
    return { item, qtyMilli: l.qtyMilli, unit: l.unit, unitSen: l.unitSen, subtotalSen: subtotalSen(l.qtyMilli, l.unitSen) };
  });
  return { lines: out, totalSen: out.reduce((n, l) => n + l.subtotalSen, 0) };
}

/** Status bayaran pembekal: belum / separa / selesai */
export function supplierPayStatus(totalSen, paidSen) {
  if (paidSen <= 0) return 'UNPAID';
  return paidSen >= totalSen ? 'PAID' : 'PARTIAL';
}

export function validateSupplierPayment({ amountSen, totalSen, paidSen, date }) {
  if (!Number.isInteger(amountSen) || amountSen <= 0) throw new Error('Jumlah bayaran mesti lebih daripada 0.');
  if (!isDate(date)) throw new Error('Tarikh bayaran tidak sah.');
  const owing = totalSen - paidSen;
  if (amountSen > owing) throw new Error('Bayaran melebihi baki yang perlu dibayar.');
  return paidSen + amountSen;
}

export function validateExpense(e) {
  if (!e.categoryId) throw new Error('Pilih kategori perbelanjaan.');
  if (!isDate(e.date)) throw new Error('Tarikh tidak sah.');
  if (!Number.isInteger(e.amountSen) || e.amountSen <= 0) throw new Error('Jumlah mesti lebih daripada 0.');
  if (!(e.method in COST_METHODS)) throw new Error('Pilih cara bayaran.');
  if (!String(e.description ?? '').trim()) throw new Error('Masukkan keterangan.');
  return true;
}

export const isMonth = (s) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s));

/** Bilangan trip pemandu dalam satu bulan daripada senarai penghantaran (batal tidak dikira). */
export function countTrips(deliveries, workerId, month) {
  return deliveries.filter((d) => d.driverId === workerId && String(d.deliveryDate ?? '').startsWith(month)
    && d.status !== 'CANCELLED').length;
}

export function calcWorkerPayment({ tripCount, rateSen }) {
  if (!Number.isInteger(tripCount) || tripCount <= 0) throw new Error('Bilangan trip mesti nombor bulat lebih daripada 0.');
  if (!Number.isInteger(rateSen) || rateSen <= 0) throw new Error('Kadar setiap trip mesti lebih daripada 0.');
  return tripCount * rateSen;
}

export function validateWorkerPayment(p) {
  if (!p.workerId) throw new Error('Pilih pekerja.');
  if (!isMonth(p.month)) throw new Error('Bulan tidak sah.');
  if (p.status === 'PAID' && !isDate(p.paymentDate)) throw new Error('Masukkan tarikh bayaran.');
  return calcWorkerPayment(p);
}

/** Jumlah kos dalam tempoh [from, to] (inklusif, YYYY-MM-DD). Rekod tanpa tarikh sah diabaikan. */
export function sumInPeriod(rows, dateKey, amountKey, from, to) {
  return rows.reduce((n, r) => {
    const d = r[dateKey];
    return isDate(d) && d >= from && d <= to ? n + (r[amountKey] ?? 0) : n;
  }, 0);
}
