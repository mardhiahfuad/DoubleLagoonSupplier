// Logik penghantaran, bil dan bayaran tulen (tiada Firebase) supaya boleh diuji.
import { calcBilling, paymentStatus } from './money.js';
import { isDate } from './pricing.js';

export const PAY_METHODS = { CASH: 'Tunai', ONLINE_TRANSFER: 'Pindahan dalam talian' };
export const PAY_STATUS_LABEL = { UNPAID: 'Belum bayar', PARTIAL: 'Separa', PAID: 'Selesai' };

/** Baris penghantaran = satu baris bagi setiap tuaian; harga diambil daripada harga yang dikunci pada pesanan. */
export function buildDeliveryLines(harvests, orderItems) {
  if (!harvests.length) throw new Error('Tiada rekod tuaian untuk pesanan ini.');
  const byId = Object.fromEntries(orderItems.map((i) => [i.id, i]));
  return harvests.map((h) => {
    const it = byId[h.orderItemId];
    if (!it || !Number.isInteger(it.priceSenPerKgSnapshot) || it.priceSenPerKgSnapshot <= 0) {
      throw new Error('Harga belum dikunci untuk satu baris pesanan. Sahkan pesanan dahulu.');
    }
    return {
      harvestId: h.id, speciesId: h.speciesId, sizeId: h.sizeId, cageCode: h.cageCode,
      loadingG: h.loadingWeightG, harvestQty: h.quantity ?? null, priceSenPerKg: it.priceSenPerKgSnapshot,
    };
  });
}

/**
 * Kira bil bagi semua baris. deadInputs[i] = { deadQty (pilihan), deadG }.
 * Jumlah muktamad = berat boleh bil x harga. Potongan = kasar - muktamad supaya
 * angka dalam bil sentiasa tepat berjumlah (beza pembundaran paling banyak 1 sen).
 */
export function computeInvoice(lines, deadInputs) {
  const out = lines.map((l, i) => {
    const d = deadInputs[i] ?? {};
    const deadG = d.deadG ?? 0;
    const dq = d.deadQty ?? null;
    if (dq !== null) {
      if (!Number.isInteger(dq) || dq < 0) throw new Error('Bilangan ikan mati mesti nombor bulat, 0 atau lebih.');
      if (Number.isInteger(l.harvestQty) && dq > l.harvestQty) {
        throw new Error(`Ikan mati (${dq} ekor) melebihi bilangan yang dituai (${l.harvestQty} ekor).`);
      }
      if (dq > 0 && deadG === 0) throw new Error('Ada ikan mati tetapi berat ikan mati 0. Masukkan berat ikan mati.');
    }
    const b = calcBilling({ loadingG: l.loadingG, deadG, priceSenPerKg: l.priceSenPerKg }); // sahkan 0 <= mati <= muatan
    return { ...l, deadQty: d.deadQty ?? null, ...b, deductionSen: b.grossSen - b.finalSen };
  });
  const sum = (k) => out.reduce((n, l) => n + l[k], 0);
  return {
    lines: out,
    totals: {
      loadingG: sum('loadingG'), deadG: sum('deadG'), billableG: sum('billableG'),
      grossSen: sum('grossSen'), deductionSen: sum('deductionSen'), finalSen: sum('finalSen'),
    },
  };
}

export const invoiceNumber = (year, n) => `DLS-${year}-${String(n).padStart(4, '0')}`;

export const outstandingSen = (finalSen, paidSen) => finalSen - paidSen;

export function validatePayment({ amountSen, outstandingSen: out, method, date }) {
  if (!Number.isInteger(amountSen) || amountSen <= 0) throw new Error('Jumlah bayaran mesti lebih daripada RM0.');
  if (!PAY_METHODS[method]) throw new Error('Pilih kaedah bayaran.');
  if (!isDate(date)) throw new Error('Tarikh bayaran tidak sah.');
  if (amountSen > out) throw new Error('Jumlah bayaran melebihi baki yang perlu dibayar.');
}

export const statusAfterPayment = (finalSen, paidSen) => (finalSen === 0 ? 'PAID' : paymentStatus(finalSen, paidSen));
