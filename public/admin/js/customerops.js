// Operasi pelanggan dan harga. Setiap perubahan ditulis serentak (writeBatch) bersama log audit.
import { db } from './firebase.js';
import { session } from './app.js';
import { collection, doc, getDocs, query, where, writeBatch, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { planPriceChange } from './pricing.js';

export const CUSTOMER_TYPES = {
  RESTAURANT: 'Restoran', FISHING_POND: 'Kolam pancing', FISH_FARMER: 'Penternak ikan',
  WHOLESALER: 'Pemborong', INDIVIDUAL: 'Individu', OTHER: 'Lain-lain',
};

const actor = () => ({ uid: session.user.uid, name: session.profile.fullName || session.user.email });
const audit = (b, action, ref, details) =>
  b.set(doc(collection(db, 'auditLogs')), { action, ref, details, by: actor(), at: serverTimestamp() });

export async function addCustomer({ name, phone, type, address }) {
  name = String(name ?? '').trim();
  phone = String(phone ?? '').trim();
  if (name.length < 2) throw new Error('Masukkan nama pelanggan.');
  if (!phone) throw new Error('Masukkan nombor telefon.');
  if (!CUSTOMER_TYPES[type]) throw new Error('Pilih jenis pelanggan.');
  const b = writeBatch(db);
  const ref = doc(collection(db, 'customers'));
  b.set(ref, { name, phone, type, address: String(address ?? '').trim(), isActive: true,
    createdAt: serverTimestamp(), createdBy: actor() });
  audit(b, 'CUSTOMER_ADD', ref.id, { name, type });
  await b.commit();
  return ref.id;
}

export async function setCustomerActive(customerId, isActive) {
  const b = writeBatch(db);
  b.update(doc(db, 'customers', customerId), { isActive });
  audit(b, isActive ? 'CUSTOMER_RESTORE' : 'CUSTOMER_ARCHIVE', customerId, {});
  await b.commit();
}

export async function listPrices(customerId) {
  const snap = await getDocs(query(collection(db, 'customerPrices'), where('customerId', '==', customerId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function setPrice({ customerId, speciesId, sizeId, priceSen, effectiveFrom }) {
  const existing = await listPrices(customerId);
  const plan = planPriceChange(existing, { customerId, speciesId, sizeId, priceSen, effectiveFrom });
  const b = writeBatch(db);
  plan.toClose.forEach((c) => b.update(doc(db, 'customerPrices', c.id), { effectiveUntil: c.effectiveUntil }));
  const ref = doc(collection(db, 'customerPrices'));
  b.set(ref, { ...plan.record, createdAt: serverTimestamp(), createdBy: actor() });
  audit(b, 'PRICE_SET', ref.id, { customerId, speciesId, sizeId, priceSen, effectiveFrom, closed: plan.toClose });
  await b.commit();
}
