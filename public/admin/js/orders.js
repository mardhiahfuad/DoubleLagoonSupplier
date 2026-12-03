// Logik pesanan tulen (tiada Firebase) supaya boleh diuji.
import { isDate, findPrice } from './pricing.js';

export const STATUS_LABEL = {
  PENDING: 'Menunggu', CONFIRMED: 'Disahkan', HARVESTED: 'Sudah dituai',
  IN_TRANSIT: 'Dalam perjalanan', DELIVERED: 'Dihantar', COMPLETED: 'Selesai', CANCELLED: 'Dibatalkan',
};

// Aliran status. Pembatalan hanya sebelum tuaian (selepas itu stok sudah bergerak).
const NEXT = {
  PENDING: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['HARVESTED', 'CANCELLED'],
  HARVESTED: ['IN_TRANSIT'],
  IN_TRANSIT: ['DELIVERED'],
  DELIVERED: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
};
export const canTransition = (from, to) => (NEXT[from] ?? []).includes(to);

export const todayStr = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD, waktu tempatan

export function validateItem(it) {
  if (!it.speciesId || !it.sizeId) throw new Error('Pilih spesies dan saiz bagi setiap baris.');
  const q = it.requestedQty ?? null;
  const w = it.requestedWeightG ?? null;
  if (q === null && w === null) throw new Error('Masukkan bilangan ekor atau berat (kg) bagi setiap baris.');
  if (q !== null && (!Number.isInteger(q) || q <= 0)) throw new Error('Bilangan ekor mesti nombor bulat lebih daripada 0.');
  if (w !== null && (!Number.isInteger(w) || w <= 0)) throw new Error('Berat mesti lebih daripada 0.');
}

export function validateOrder({ customerId, requestedDeliveryDate, items }, today) {
  if (!customerId) throw new Error('Pilih pelanggan.');
  if (!isDate(requestedDeliveryDate)) throw new Error('Pilih tarikh penghantaran.');
  if (requestedDeliveryDate < today) throw new Error('Tarikh penghantaran tidak boleh sebelum hari ini.');
  if (!Array.isArray(items) || items.length === 0) throw new Error('Tambah sekurang-kurangnya satu baris ikan.');
  items.forEach(validateItem);
  const seen = new Set();
  for (const it of items) {
    const k = `${it.speciesId}|${it.sizeId}`;
    if (seen.has(k)) throw new Error('Spesies dan saiz yang sama disenaraikan dua kali. Gabungkan dalam satu baris.');
    seen.add(k);
  }
}

/** Baris yang tiada harga untuk pelanggan pada tarikh itu (bil muktamad mesti disekat). */
export function missingPrices(items, prices, customerId, date) {
  return items.filter((it) => !findPrice(prices, { customerId, speciesId: it.speciesId, sizeId: it.sizeId, date }));
}

/** Stok aktif untuk spesies dan saiz: jumlah ekor dan kod kolam. */
export function availableStock(batches, speciesId, sizeId) {
  const hits = batches.filter((b) => b.status === 'ACTIVE' && b.speciesId === speciesId &&
    b.sizeId === sizeId && b.currentQty > 0);
  return {
    qty: hits.reduce((n, b) => n + b.currentQty, 0),
    cages: hits.map((b) => b.cageCode).sort(),
  };
}
