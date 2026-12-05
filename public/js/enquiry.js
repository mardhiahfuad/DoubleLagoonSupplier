// Logik pertanyaan tulen (tiada Firebase). Sepadan dengan firestore.rules untuk koleksi `enquiries`.
import { isDate } from '../admin/js/pricing.js';

export const ENQUIRY_STATUS = { BARU: 'Baru', DIHUBUNGI: 'Sudah dihubungi', SELESAI: 'Selesai' };

const clean = (v) => String(v ?? '').trim();

/** Semak dan bina dokumen pertanyaan. Lontar ralat Melayu jika tidak sah. createdAt ditambah oleh pemanggil. */
export function buildEnquiry(f, today) {
  const name = clean(f.name);
  const phone = clean(f.phone);
  if (!name) throw new Error('Sila masukkan nama.');
  if (name.length > 100) throw new Error('Nama terlalu panjang.');
  const digits = phone.replace(/\D/g, '');
  if (!/^[+\d][\d\s-]*$/.test(phone) || digits.length < 9 || digits.length > 13 || phone.length > 30) {
    throw new Error('Nombor telefon tidak sah. Contoh: 012-3456789.');
  }
  const doc = { name, phone, status: 'BARU' };
  const species = clean(f.species);
  const estimate = clean(f.estimate);
  const destination = clean(f.destination);
  const remarks = clean(f.remarks);
  const deliveryDate = clean(f.deliveryDate);
  if (species) { if (species.length > 100) throw new Error('Pilihan spesies tidak sah.'); doc.species = species; }
  if (estimate) { if (estimate.length > 100) throw new Error('Anggaran terlalu panjang.'); doc.estimate = estimate; }
  if (destination) { if (destination.length > 300) throw new Error('Destinasi terlalu panjang.'); doc.destination = destination; }
  if (remarks) { if (remarks.length > 1000) throw new Error('Catatan terlalu panjang (maksimum 1000 aksara).'); doc.remarks = remarks; }
  if (deliveryDate) {
    if (!isDate(deliveryDate)) throw new Error('Tarikh tidak sah.');
    if (deliveryDate < today) throw new Error('Tarikh diperlukan tidak boleh sebelum hari ini.');
    doc.deliveryDate = deliveryDate;
  }
  return doc;
}

/** Pautan WhatsApp daripada nombor telefon Malaysia. Return null jika tidak boleh. */
export function waLink(phone) {
  let d = clean(phone).replace(/\D/g, '');
  if (d.startsWith('0')) d = `6${d}`;
  if (!d.startsWith('60') || d.length < 10) return null;
  return `https://wa.me/${d}`;
}
