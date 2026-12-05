// Gred ikan dalam satu transaksi: batch sumber, batch baharu, kolam, pergerakan dan rekod gred dikemas kini bersama.
import { db } from './firebase.js';
import { session } from './app.js';
import { doc, collection, runTransaction, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { planGrade } from './grading.js';

const actor = () => ({ uid: session.user.uid, name: session.profile.fullName || session.user.email });

export async function gradeBatch({ batchId, qty, newSizeId, targetCageId, date, remarks = '' }) {
  const srcRef = doc(db, 'fishBatches', batchId);
  const newRef = doc(collection(db, 'fishBatches'));
  return runTransaction(db, async (tx) => {
    const srcSnap = await tx.get(srcRef);
    if (!srcSnap.exists()) throw new Error('Batch tidak dijumpai.');
    const src = srcSnap.data();
    const srcCageRef = doc(db, 'cages', src.cageId);
    const toSame = !targetCageId || targetCageId === src.cageId;
    const tgtRef = toSame ? srcCageRef : doc(db, 'cages', targetCageId);
    const [srcCageSnap, tgtSnap] = toSame ? [await tx.get(srcCageRef), null] : [await tx.get(srcCageRef), await tx.get(tgtRef)];
    if (!toSame && !tgtSnap.exists()) throw new Error('Kolam sasaran tidak dijumpai.');
    const target = toSame ? null : { id: tgtRef.id, ...tgtSnap.data() };
    const plan = planGrade({ batch: src, cageId: src.cageId, qty, newSizeId, target, date });
    const tgtCode = toSame ? src.cageCode : target.code;

    // Batch baharu (saiz baharu) di kolam sasaran
    tx.set(newRef, {
      cageId: tgtRef.id, cageCode: tgtCode, speciesId: src.speciesId, sizeId: newSizeId,
      status: 'ACTIVE', initialQty: qty, currentQty: qty, parentBatchId: batchId,
      note: `Gred daripada kolam ${src.cageCode}`, startedAt: serverTimestamp(), createdBy: actor(),
    });
    // Batch sumber
    if (plan.all) {
      tx.update(srcRef, { currentQty: 0, status: 'CLOSED', closeReason: 'GRADED', closedAt: serverTimestamp() });
    } else {
      tx.update(srcRef, { currentQty: plan.remaining });
    }
    // Kolam
    if (plan.sameCage) {
      tx.update(srcCageRef, { status: 'OCCUPIED', activeBatchId: newRef.id });
    } else {
      tx.update(tgtRef, { status: 'OCCUPIED', activeBatchId: newRef.id });
      if (plan.all) tx.update(srcCageRef, { status: 'AVAILABLE', activeBatchId: null });
    }
    // Pergerakan stok (append-only)
    const at = serverTimestamp();
    tx.set(doc(collection(db, 'stockMovements')), { batchId, cageId: src.cageId, type: 'GRADE_OUT', quantity: qty,
      balanceAfter: plan.remaining, reason: `Gred ke saiz baharu (kolam ${tgtCode})`, at, by: actor() });
    tx.set(doc(collection(db, 'stockMovements')), { batchId: newRef.id, cageId: tgtRef.id, type: 'GRADE_IN', quantity: qty,
      balanceAfter: qty, reason: `Gred daripada kolam ${src.cageCode}`, at, by: actor() });
    // Rekod gred
    const gradeRef = doc(collection(db, 'gradingRecords'));
    tx.set(gradeRef, {
      sourceBatchId: batchId, newBatchId: newRef.id, speciesId: src.speciesId, oldSizeId: src.sizeId, newSizeId,
      fromCage: src.cageCode, toCage: tgtCode, qty, gradeDate: date, remarks: String(remarks).trim(),
      sourceClosed: plan.all, createdMs: Date.now(), by: actor(),
    });
    tx.set(doc(collection(db, 'auditLogs')), { action: 'GRADE', ref: gradeRef.id,
      details: { batchId, newBatchId: newRef.id, qty, newSizeId, fromCage: src.cageCode, toCage: tgtCode }, by: actor(), at: serverTimestamp() });
    return newRef.id;
  });
}
