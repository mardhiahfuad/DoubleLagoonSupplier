// Logik stok tulen (tiada Firebase) supaya boleh diuji.
// Kuantiti sentiasa integer >= 0. Jenis pergerakan menentukan tanda.
export const MOVEMENT = {
  STOCK_IN:    { sign: +1, label: 'Tambah stok', needsReason: false },
  MORTALITY:   { sign: -1, label: 'Ikan mati', needsReason: false },
  ADJUST_UP:   { sign: +1, label: 'Pelarasan (tambah)', needsReason: true },
  ADJUST_DOWN: { sign: -1, label: 'Pelarasan (kurang)', needsReason: true },
  HARVEST:     { sign: -1, label: 'Tuaian', needsReason: false },
  GRADE_OUT:   { sign: -1, label: 'Gred: dipindah keluar', needsReason: false, system: true },
  GRADE_IN:    { sign: +1, label: 'Gred: diterima', needsReason: false, system: true },
};

export function applyMovement(currentQty, type, qty, reason = '') {
  const m = MOVEMENT[type];
  if (!m || m.system) throw new Error('Jenis pergerakan tidak sah.');
  if (!Number.isInteger(currentQty) || currentQty < 0) throw new Error('Stok semasa tidak sah.');
  if (!Number.isInteger(qty) || qty <= 0) throw new Error('Kuantiti mesti nombor bulat lebih daripada 0.');
  if (m.needsReason && String(reason).trim().length < 3) throw new Error('Sebab diperlukan untuk pelarasan.');
  const next = currentQty + m.sign * qty;
  if (next < 0) throw new Error(`Stok tidak mencukupi. Stok semasa: ${currentQty}.`);
  return next;
}
