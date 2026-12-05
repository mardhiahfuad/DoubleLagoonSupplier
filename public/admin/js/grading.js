// Logik tulen gred ikan: pindah sebahagian/semua ikan satu batch ke saiz baharu.
import { isDate } from './pricing.js';

/**
 * batch: { currentQty, sizeId, status }, target: { id, status, activeBatchId } | null (null = kolam sama)
 * Peraturan: satu spesies dan satu saiz bagi setiap batch aktif dalam satu kolam.
 *  - Semua ikan dipindah: boleh kekal di kolam sama (tukar saiz) atau ke kolam kosong.
 *  - Sebahagian: mesti ke kolam kosong yang lain.
 */
export function planGrade({ batch, cageId, qty, newSizeId, target, date }) {
  if (!batch || batch.status !== 'ACTIVE') throw new Error('Batch sumber tidak aktif.');
  if (!isDate(date)) throw new Error('Tarikh tidak sah.');
  if (!newSizeId) throw new Error('Pilih saiz baharu.');
  if (newSizeId === batch.sizeId) throw new Error('Saiz baharu sama dengan saiz semasa.');
  if (!Number.isInteger(qty) || qty <= 0) throw new Error('Bilangan mesti nombor bulat lebih daripada 0.');
  if (qty > batch.currentQty) throw new Error(`Stok tidak mencukupi. Stok semasa: ${batch.currentQty}.`);
  const all = qty === batch.currentQty;
  const sameCage = !target || target.id === cageId;
  if (sameCage && !all) throw new Error('Jika hanya sebahagian ikan digred, pilih kolam kosong yang lain untuk saiz baharu.');
  if (!sameCage && (target.status !== 'AVAILABLE' || target.activeBatchId)) {
    throw new Error('Kolam sasaran bukan kolam kosong. Satu kolam hanya boleh ada satu spesies dan satu saiz.');
  }
  return { all, sameCage, remaining: batch.currentQty - qty };
}
