// Operasi pembelian, perbelanjaan dan gaji pekerja. Semua tulis disertakan log audit.
import { db } from './firebase.js';
import { session } from './app.js';
import { collection, doc, runTransaction, writeBatch, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { isDate } from './pricing.js';
import { buildPurchase, supplierPayStatus, validateSupplierPayment, validateExpense, validateWorkerPayment } from './costs.js';

const actor = () => ({ uid: session.user.uid, name: session.profile.fullName || session.user.email });
const audit = (w, action, ref, details) =>
  w.set(doc(collection(db, 'auditLogs')), { action, ref, details, by: actor(), at: serverTimestamp() });

export async function addSupplier({ name, phone, address }) {
  const n = String(name ?? '').trim();
  if (!n) throw new Error('Nama pembekal diperlukan.');
  const ref = doc(collection(db, 'suppliers'));
  const w = writeBatch(db);
  w.set(ref, { name: n, phone: String(phone ?? '').trim(), address: String(address ?? '').trim(), isActive: true, createdMs: Date.now() });
  audit(w, 'SUPPLIER_CREATE', ref.id, { name: n });
  await w.commit();
  return ref.id;
}

/** Rekod pembelian. paidSen = jumlah yang sudah dibayar sekarang (0 jika hutang). */
export async function createPurchase({ supplierId, supplierName, date, lines, paidSen = 0, remarks }) {
  if (!isDate(date)) throw new Error('Tarikh pembelian tidak sah.');
  const { lines: built, totalSen } = buildPurchase(lines);
  if (!Number.isInteger(paidSen) || paidSen < 0) throw new Error('Jumlah dibayar tidak sah.');
  if (paidSen > totalSen) throw new Error('Jumlah dibayar melebihi jumlah pembelian.');
  const ref = doc(collection(db, 'purchases'));
  const w = writeBatch(db);
  w.set(ref, {
    supplierId: supplierId || null, supplierName: supplierName || '', date, totalSen, paidSen,
    paymentStatus: supplierPayStatus(totalSen, paidSen), remarks: String(remarks ?? '').trim(),
    payHistory: paidSen > 0 ? [{ amountSen: paidSen, date, atMs: Date.now(), by: actor().name }] : [],
    createdMs: Date.now(), createdBy: actor(),
  });
  built.forEach((l, i) => w.set(doc(collection(db, 'purchaseItems')), { purchaseId: ref.id, seq: i, ...l }));
  audit(w, 'PURCHASE_CREATE', ref.id, { totalSen, paidSen, items: built.length });
  await w.commit();
  return ref.id;
}

/** Bayar pembekal (separa atau penuh). Baki dibaca semula dalam transaksi. */
export async function paySupplier({ purchaseId, amountSen, date }) {
  const ref = doc(db, 'purchases', purchaseId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Pembelian tidak dijumpai.');
    const p = snap.data();
    const paidSen = validateSupplierPayment({ amountSen, totalSen: p.totalSen, paidSen: p.paidSen, date });
    tx.update(ref, {
      paidSen, paymentStatus: supplierPayStatus(p.totalSen, paidSen),
      payHistory: [...(p.payHistory ?? []), { amountSen, date, atMs: Date.now(), by: actor().name }],
    });
    audit(tx, 'PURCHASE_PAY', purchaseId, { amountSen, date });
  });
}

export async function addExpense(e) {
  validateExpense(e);
  const ref = doc(collection(db, 'expenses'));
  const w = writeBatch(db);
  w.set(ref, {
    categoryId: e.categoryId, categoryName: e.categoryName, deliveryId: e.deliveryId || null,
    deliveryLabel: e.deliveryLabel || '', date: e.date, description: e.description.trim(),
    amountSen: e.amountSen, method: e.method, createdMs: Date.now(), createdBy: actor(),
  });
  audit(w, 'EXPENSE_CREATE', ref.id, { amountSen: e.amountSen, category: e.categoryName, deliveryId: e.deliveryId || null });
  await w.commit();
  return ref.id;
}

export async function addWorkerPayment(p) {
  const totalSen = validateWorkerPayment(p);
  const ref = doc(collection(db, 'workerPayments'));
  const w = writeBatch(db);
  w.set(ref, {
    workerId: p.workerId, workerName: p.workerName, month: p.month, tripCount: p.tripCount, rateSen: p.rateSen,
    totalSen, status: p.status, paymentDate: p.status === 'PAID' ? p.paymentDate : null,
    createdMs: Date.now(), createdBy: actor(),
  });
  audit(w, 'WORKER_PAYMENT_CREATE', ref.id, { workerId: p.workerId, month: p.month, totalSen, status: p.status });
  await w.commit();
  return ref.id;
}

export async function markWorkerPaid({ id, date }) {
  if (!isDate(date)) throw new Error('Tarikh bayaran tidak sah.');
  const ref = doc(db, 'workerPayments', id);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Rekod tidak dijumpai.');
    if (snap.data().status === 'PAID') throw new Error('Sudah dibayar.');
    tx.update(ref, { status: 'PAID', paymentDate: date });
    audit(tx, 'WORKER_PAYMENT_PAID', id, { date });
  });
}
