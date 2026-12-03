// Logik harga tulen (tiada Firebase) supaya boleh diuji.
// Tarikh ialah rentetan 'YYYY-MM-DD' (boleh dibandingkan terus). Harga = sen per kg (integer).

export function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function dayBefore(s) {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

export const covers = (p, date) =>
  p.effectiveFrom <= date && (p.effectiveUntil == null || date <= p.effectiveUntil);

/** Cari harga yang berkuat kuasa pada tarikh itu. Return null jika tiada (bil muktamad mesti disekat). */
export function findPrice(prices, { customerId, speciesId, sizeId, date }) {
  const hits = prices.filter((p) =>
    p.isActive !== false && p.customerId === customerId && p.speciesId === speciesId &&
    p.sizeId === sizeId && covers(p, date));
  if (!hits.length) return null;
  return hits.sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
}

/**
 * Rancang perubahan harga: tutup rekod terbuka sehari sebelum tarikh baharu, kemudian
 * cipta rekod baharu. Tidak menulis semula harga lama. Tolak jika sudah ada harga yang
 * bermula pada atau selepas tarikh baharu (elak pertindihan).
 */
export function planPriceChange(existing, { customerId, speciesId, sizeId, priceSen, effectiveFrom }) {
  if (!customerId || !speciesId || !sizeId) throw new Error('Pilih pelanggan, spesies dan saiz.');
  if (!Number.isInteger(priceSen) || priceSen <= 0) throw new Error('Harga mesti lebih daripada 0.');
  if (!isDate(effectiveFrom)) throw new Error('Tarikh berkuat kuasa tidak sah.');

  const same = existing.filter((p) => p.isActive !== false && p.customerId === customerId &&
    p.speciesId === speciesId && p.sizeId === sizeId);
  if (same.some((p) => p.effectiveFrom >= effectiveFrom)) {
    throw new Error('Sudah ada harga yang bermula pada atau selepas tarikh ini. Pilih tarikh yang lebih lewat.');
  }
  const toClose = same
    .filter((p) => p.effectiveUntil == null || p.effectiveUntil >= effectiveFrom)
    .map((p) => ({ id: p.id, effectiveUntil: dayBefore(effectiveFrom) }));
  return {
    toClose,
    record: { customerId, speciesId, sizeId, priceSen, effectiveFrom, effectiveUntil: null, isActive: true },
  };
}
