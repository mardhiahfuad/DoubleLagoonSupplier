// Logik tuaian tulen (tiada Firebase) supaya boleh diuji.
import { applyMovement } from './stock.js';

/** Semak tuaian; pulangkan baki batch selepas tuaian. Lontar ralat Melayu jika tidak sah. */
export function validateHarvest({ batch, item, qty, loadingG }) {
  if (!batch || batch.status !== 'ACTIVE') throw new Error('Pilih batch yang aktif.');
  if (!item) throw new Error('Pilih baris pesanan.');
  if (item.harvestComplete === true) throw new Error('Baris ini sudah ditanda siap dituai.');
  if (batch.speciesId !== item.speciesId || batch.sizeId !== item.sizeId) {
    throw new Error('Spesies atau saiz batch tidak sepadan dengan baris pesanan.');
  }
  if (!Number.isInteger(loadingG) || loadingG <= 0) throw new Error('Berat muatan mesti lebih daripada 0.');
  return applyMovement(batch.currentQty, 'HARVEST', qty); // semak qty bulat > 0 dan stok mencukupi
}

/** Adakah semua baris siap dituai selepas baris ini ditanda (jika isFinal)? */
export function allItemsComplete(items, currentItemId, isFinal) {
  return items.every((it) => (it.id === currentItemId ? (isFinal || it.harvestComplete === true) : it.harvestComplete === true));
}
