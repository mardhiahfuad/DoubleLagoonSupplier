// Rekod tuaian dalam satu transaksi: kurangkan stok batch, tambah pergerakan stok,
// cipta rekod tuaian, tanda baris siap, dan (jika semua baris siap) tukar status pesanan.
import { db } from './firebase.js';
import { session } from './app.js';
import { collection, doc, runTransaction, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { validateHarvest, allItemsComplete } from './harvest.js';
import { isDate } from './pricing.js';

const actor = () => ({ uid: session.user.uid, name: session.profile.fullName || session.user.email });

export async function recordHarvest({ orderId, itemId, itemIds, batchId, qty, loadingG, isFinal, date }) {
  if (!isDate(date)) throw new Error('Tarikh tuaian tidak sah.');
  const orderRef = doc(db, 'salesOrders', orderId);
  const batchRef = doc(db, 'fishBatches', batchId);
  const itemRefs = itemIds.map((id) => doc(db, 'orderItems', id));
  const harvestRef = doc(collection(db, 'harvests'));

  return runTransaction(db, async (tx) => {
    const [orderSnap, batchSnap, ...itemSnaps] = await Promise.all([
      tx.get(orderRef), tx.get(batchRef), ...itemRefs.map((r) => tx.get(r)),
    ]);
    if (!orderSnap.exists() || !batchSnap.exists()) throw new Error('Pesanan atau batch tidak dijumpai.');
    const order = orderSnap.data();
    if (order.status !== 'CONFIRMED') throw new Error('Hanya pesanan berstatus "Disahkan" boleh dituai.');
    const items = itemSnaps.map((s) => ({ id: s.id, ...s.data() }));
    const item = items.find((i) => i.id === itemId);
    const batch = { id: batchSnap.id, ...batchSnap.data() };
    const balance = validateHarvest({ batch, item, qty, loadingG });

    tx.update(batchRef, { currentQty: balance });
    tx.set(doc(collection(db, 'stockMovements')), {
      batchId, cageId: batch.cageId, type: 'HARVEST', quantity: qty, balanceAfter: balance,
      reason: `Tuaian untuk ${order.customerName}`, harvestId: harvestRef.id, at: serverTimestamp(), by: actor(),
    });
    tx.set(harvestRef, {
      orderId, orderItemId: itemId, batchId, cageId: batch.cageId, cageCode: batch.cageCode,
      speciesId: batch.speciesId, sizeId: batch.sizeId, quantity: qty, loadingWeightG: loadingG,
      harvestDate: date, createdMs: Date.now(), by: actor(),
    });
    if (isFinal) tx.update(doc(db, 'orderItems', itemId), { harvestComplete: true });
    if (allItemsComplete(items, itemId, isFinal)) {
      tx.update(orderRef, {
        status: 'HARVESTED',
        statusHistory: [...(order.statusHistory ?? []),
          { status: 'HARVESTED', atMs: Date.now(), by: actor().name, note: 'Semua baris siap dituai' }],
      });
    }
    tx.set(doc(collection(db, 'auditLogs')), {
      action: 'HARVEST', ref: harvestRef.id, details: { orderId, batchId, qty, loadingG }, by: actor(), at: serverTimestamp(),
    });
    return balance;
  });
}
