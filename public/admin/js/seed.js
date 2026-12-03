// Data awal. Sengaja TIDAK mengandungi had kapasiti, kadar kematian atau sempadan saiz
// (belum disahkan pemilik). Nama saiz ialah placeholder yang boleh diubah dalam Tetapan.
export const SPECIES = [
  'Siakap', 'Siakap putih', 'Siakap merah', 'Kerapu', 'Kerapu hybrid', 'Kerapu bunga',
];
// Placeholder sahaja; pemilik perlu sahkan label dan sempadan sebenar.
export const SIZES = ['Kecil', '500g', '1kg', '2kg ke atas'];
export const EXPENSE_CATEGORIES = ['Minyak', 'Penyelenggaraan', 'Makanan', 'Penjagaan kolam', 'Lain-lain'];
// Plat sebenar belum diketahui; ganti dalam Tetapan.
export const VEHICLES = [
  ['HILUX 1', 'HILUX'], ['HILUX 2', 'HILUX'], ['HILUX 3', 'HILUX'], ['HILUX 4', 'HILUX'], ['LORI 1', 'LORRY'],
];
export const cageCodes = () => Array.from({ length: 60 }, (_, i) => `C${String(i + 1).padStart(2, '0')}`);
