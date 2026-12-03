// Operasi pesanan. Status dan sejarah dikemas kini dalam transaksi; setiap perubahan ada log audit.
import { db } from './firebase.js';
import { session } from './app.js';
import { collection, doc, getDoc, getDocs, query, where, runTransaction, writeBatch, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { findPrice } from './pricing.js';
import { listPrices } from './customerops.js';
import { canTransition, validateOrder, missingPrices, todayStr, STATUS_LABEL } from './orders.js';

const actor = () => ({ uid: session.user.uid, name: session.profile.fullName || session.user.email });
const audit = (w, action, ref, details) =>
  w.set(doc(collection(db, 'auditLogs')), { action, ref, details, by: actor(), at: serverTimestamp() });
const entry = (status, note = '') => ({ status, atMs: Date.now(), by: actor().name, note });

export async function createOrder({ customerId, customerName, requestedDeliveryDate, deliveryAddress, remarks, items }) {
  validateOrder({ customerId, requestedDeliveryDate, items }, todayStr());
  const b = writeBatch(db);
  const ref = doc(collection(db, 'salesOrders'));
  b.set(ref, {
    customerId, customerName, requestedDeliveryDate,
    deliveryAddress: String(deliveryAddress ?? '').trim(), remarks: String(remarks ?? '').trim(),
    status: 'PENDING', itemCount: items.length, createdMs: Date.now(),
    orderDate: serverTimestamp(), statusHistory: [entry('PENDING', 'Pesanan dicipta')], createdBy: actor(),
  });
  items.forEach((it) => b.set(doc(collection(db, 'orderItems')), {
    orderId: ref.id, speciesId: it.speciesId, sizeId: it.sizeId,
    requestedQty: it.requestedQty ?? null, requestedWeightG: it.requestedWeightG ?? null,
    priceSenPerKgSnapshot: null, // dikunci semasa pesanan disahkan
  }));
  audit(b, 'ORDER_CREATE', ref.id, { customerId, items: items.length });
  await b.commit();
  return ref.id;
}

export async function listItems(orderId) {
  const snap = await getDocs(query(collection(db, 'orderItems'), where('orderId', '==', orderId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/** Sahkan pesanan: harga mesti ada untuk setiap baris, kemudian dikunci sebagai snapshot. */
export async function confirmOrder(orderId, itemLabel) {
  const orderRef = doc(db, 'salesOrders', orderId);
  const first = await getDoc(orderRef);
  if (!first.exists()) throw new Error('Pesanan tidak dijumpai.');
  const items = await listItems(orderId);
  const prices = await listPrices(first.data().customerId);
  const date = todayStr();
  const missing = missingPrices(items, prices, first.data().customerId, date);
  if (missing.length) {
    throw new Error(`Tiada harga untuk: ${missing.map(itemLabel).join('; ')}. Tetapkan harga di menu Pelanggan dahulu.`);
  }
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef);
    const o = snap.data();
    if (!canTransition(o.status, 'CONFIRMED')) throw new Error(`Pesanan berstatus "${STATUS_LABEL[o.status]}" tidak boleh disahkan.`);
    items.forEach((it) => {
      const p = findPrice(prices, { customerId: o.customerId, speciesId: it.speciesId, sizeId: it.sizeId, date });
      tx.update(doc(db, 'orderItems', it.id), { priceSenPerKgSnapshot: p.priceSen, priceDate: date });
    });
    tx.update(orderRef, { status: 'CONFIRMED', statusHistory: [...(o.statusHistory ?? []), entry('CONFIRMED', 'Harga dikunci')] });
    tx.set(doc(collection(db, 'auditLogs')), { action: 'ORDER_CONFIRM', ref: orderId, details: { date }, by: actor(), at: serverTimestamp() });
  });
}

export async function cancelOrder(orderId, reason) {
  reason = String(reason ?? '').trim();
  if (reason.length < 3) throw new Error('Sebab pembatalan diperlukan.');
  const orderRef = doc(db, 'salesOrders', orderId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists()) throw new Error('Pesanan tidak dijumpai.');
    const o = snap.data();
    if (!canTransition(o.status, 'CANCELLED')) throw new Error(`Pesanan berstatus "${STATUS_LABEL[o.status]}" tidak boleh dibatalkan.`);
    tx.update(orderRef, { status: 'CANCELLED', statusHistory: [...(o.statusHistory ?? []), entry('CANCELLED', reason)] });
    tx.set(doc(collection(db, 'auditLogs')), { action: 'ORDER_CANCEL', ref: orderId, details: { reason }, by: actor(), at: serverTimestamp() });
  });
}
