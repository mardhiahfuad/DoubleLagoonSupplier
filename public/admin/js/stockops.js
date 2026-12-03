// Operasi stok dalam transaksi Firestore: baki batch, pergerakan dan status kolam
// sentiasa dikemas kini bersama (semua berjaya atau semua gagal).
import { db } from './firebase.js';
import { session } from './app.js';
import { doc, collection, runTransaction, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { applyMovement } from './stock.js';

const actor = () => ({ uid: session.user.uid, name: session.profile.fullName || session.user.email });

function audit(tx, action, ref, details) {
  tx.set(doc(collection(db, 'auditLogs')), {
    action, ref, details, by: actor(), at: serverTimestamp(),
  });
}

export async function startBatch({ cageId, speciesId, sizeId, qty, note = '' }) {
  if (!speciesId || !sizeId) throw new Error('Pilih spesies dan saiz.');
  if (!Number.isInteger(qty) || qty <= 0) throw new Error('Bilangan ikan mesti nombor bulat lebih daripada 0.');
  return runTransaction(db, async (tx) => {
    const cageRef = doc(db, 'cages', cageId);
    const cage = await tx.get(cageRef);
    if (!cage.exists()) throw new Error('Kolam tidak dijumpai.');
    if (cage.data().status !== 'AVAILABLE' || cage.data().activeBatchId) {
      throw new Error('Kolam ini sudah ada batch aktif atau sedang diselenggara.');
    }
    const batchRef = doc(collection(db, 'fishBatches'));
    tx.set(batchRef, {
      cageId, cageCode: cage.data().code, speciesId, sizeId,
      status: 'ACTIVE', initialQty: qty, currentQty: qty, note,
      startedAt: serverTimestamp(), createdBy: actor(),
    });
    tx.update(cageRef, { status: 'OCCUPIED', activeBatchId: batchRef.id });
    tx.set(doc(collection(db, 'stockMovements')), {
      batchId: batchRef.id, cageId, type: 'STOCK_IN', quantity: qty,
      balanceAfter: qty, reason: 'Batch baru', at: serverTimestamp(), by: actor(),
    });
    audit(tx, 'BATCH_START', batchRef.id, { cageId, qty });
    return batchRef.id;
  });
}

export async function recordMovement({ batchId, type, qty, reason = '' }) {
  return runTransaction(db, async (tx) => {
    const batchRef = doc(db, 'fishBatches', batchId);
    const snap = await tx.get(batchRef);
    if (!snap.exists()) throw new Error('Batch tidak dijumpai.');
    const b = snap.data();
    if (b.status !== 'ACTIVE') throw new Error('Batch ini sudah ditutup.');
    const next = applyMovement(b.currentQty, type, qty, reason); // lontar ralat jika tidak sah
    tx.update(batchRef, { currentQty: next });
    tx.set(doc(collection(db, 'stockMovements')), {
      batchId, cageId: b.cageId, type, quantity: qty, balanceAfter: next,
      reason: reason.trim(), at: serverTimestamp(), by: actor(),
    });
    audit(tx, 'STOCK_' + type, batchId, { qty, next });
    return next;
  });
}

export async function closeBatch({ batchId }) {
  return runTransaction(db, async (tx) => {
    const batchRef = doc(db, 'fishBatches', batchId);
    const snap = await tx.get(batchRef);
    if (!snap.exists()) throw new Error('Batch tidak dijumpai.');
    const b = snap.data();
    if (b.status !== 'ACTIVE') throw new Error('Batch ini sudah ditutup.');
    if (b.currentQty !== 0) {
      throw new Error(`Masih ada ${b.currentQty} ekor. Catat tuaian atau pelarasan kurang dahulu supaya stok jadi 0.`);
    }
    tx.update(batchRef, { status: 'CLOSED', closedAt: serverTimestamp() });
    tx.update(doc(db, 'cages', b.cageId), { status: 'AVAILABLE', activeBatchId: null });
    audit(tx, 'BATCH_CLOSE', batchId, { cageId: b.cageId });
  });
}
