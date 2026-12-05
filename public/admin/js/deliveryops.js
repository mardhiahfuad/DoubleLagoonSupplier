// Operasi penghantaran, bil dan bayaran. Semua dalam transaksi Firestore.
import { db } from './firebase.js';
import { session } from './app.js';
import { collection, doc, getDocs, query, where, runTransaction, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { isDate } from './pricing.js';
import { listItems } from './orderops.js';
import { todayStr } from './orders.js';
import { buildDeliveryLines, computeInvoice, invoiceNumber, validatePayment, statusAfterPayment } from './delivery.js';

const actor = () => ({ uid: session.user.uid, name: session.profile.fullName || session.user.email });
const hist = (o, status, note) => [...(o.statusHistory ?? []), { status, atMs: Date.now(), by: actor().name, note }];
const auditTx = (tx, action, ref, details) =>
  tx.set(doc(collection(db, 'auditLogs')), { action, ref, details, by: actor(), at: serverTimestamp() });

export async function listDeliveryItems(deliveryId) {
  const snap = await getDocs(query(collection(db, 'deliveryItems'), where('deliveryId', '==', deliveryId)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.seq - b.seq);
}

/** Cipta penghantaran untuk pesanan yang sudah dituai. Satu penghantaran = satu pelanggan. */
export async function createDelivery({ orderId, vehicleId, vehicleLabel, driverId, driverName, date, destination }) {
  if (!vehicleId) throw new Error('Pilih kenderaan.');
  if (!driverId) throw new Error('Pilih pemandu.');
  if (!isDate(date)) throw new Error('Tarikh penghantaran tidak sah.');
  const hSnap = await getDocs(query(collection(db, 'harvests'), where('orderId', '==', orderId)));
  const harvests = hSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.createdMs - b.createdMs);
  const items = await listItems(orderId);
  const lines = buildDeliveryLines(harvests, items); // lontar ralat jika harga belum dikunci

  const orderRef = doc(db, 'salesOrders', orderId);
  const deliveryRef = doc(collection(db, 'deliveries'));
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(orderRef);
    if (!snap.exists()) throw new Error('Pesanan tidak dijumpai.');
    const o = snap.data();
    if (o.status !== 'HARVESTED') throw new Error('Hanya pesanan "Sudah dituai" boleh dihantar.');
    tx.set(deliveryRef, {
      orderId, customerId: o.customerId, customerName: o.customerName,
      vehicleId, vehicleLabel, driverId, driverName, deliveryDate: date,
      destination: String(destination ?? '').trim(), status: 'IN_TRANSIT',
      createdMs: Date.now(), createdBy: actor(),
    });
    lines.forEach((l, i) => tx.set(doc(collection(db, 'deliveryItems')), {
      deliveryId: deliveryRef.id, seq: i, ...l, deadQty: null, deadG: 0, billableG: null,
      grossSen: null, deductionSen: null, finalSen: null,
    }));
    tx.update(orderRef, { status: 'IN_TRANSIT', statusHistory: hist(o, 'IN_TRANSIT', `${vehicleLabel}, ${driverName}`) });
    auditTx(tx, 'DELIVERY_CREATE', deliveryRef.id, { orderId, vehicleId, driverId });
  });
  return deliveryRef.id;
}

/**
 * Muktamadkan penghantaran: kira bil, jana invoice dengan nombor unik (snapshot tidak boleh diubah),
 * tanda penghantaran dan pesanan sebagai DELIVERED.
 * inputs: [{ itemId, deadQty, deadG }]
 */
export async function finalizeDelivery({ deliveryId, inputs }) {
  const items = await listDeliveryItems(deliveryId);
  const byId = Object.fromEntries(inputs.map((i) => [i.itemId, i]));
  const calc = computeInvoice(items, items.map((it) => byId[it.id] ?? {})); // sahkan semua peraturan berat

  const deliveryRef = doc(db, 'deliveries', deliveryId);
  const invoiceRef = doc(collection(db, 'invoices'));
  const year = todayStr().slice(0, 4);
  const counterRef = doc(db, 'counters', `invoice-${year}`);

  return runTransaction(db, async (tx) => {
    const dSnap = await tx.get(deliveryRef);
    if (!dSnap.exists()) throw new Error('Penghantaran tidak dijumpai.');
    const d = dSnap.data();
    if (d.status !== 'IN_TRANSIT') throw new Error('Penghantaran ini sudah dimuktamadkan.');
    const orderRef = doc(db, 'salesOrders', d.orderId);
    const [oSnap, cSnap] = await Promise.all([tx.get(orderRef), tx.get(counterRef)]);
    const o = oSnap.data();
    const n = (cSnap.exists() ? cSnap.data().last : 0) + 1;
    const number = invoiceNumber(year, n);
    const t = calc.totals;
    const status = statusAfterPayment(t.finalSen, 0);

    tx.set(counterRef, { last: n });
    calc.lines.forEach((l) => tx.update(doc(db, 'deliveryItems', l.id), {
      deadQty: l.deadQty, deadG: l.deadG, billableG: l.billableG,
      grossSen: l.grossSen, deductionSen: l.deductionSen, finalSen: l.finalSen,
    }));
    tx.set(invoiceRef, {
      invoiceNumber: number, invoiceDate: todayStr(), orderId: d.orderId, deliveryId,
      customerId: d.customerId, customerName: d.customerName, destination: d.destination,
      lines: calc.lines.map((l) => ({
        speciesId: l.speciesId, sizeId: l.sizeId, cageCode: l.cageCode, loadingG: l.loadingG, harvestQty: l.harvestQty ?? null,
        deadQty: l.deadQty, deadG: l.deadG, billableG: l.billableG, priceSenPerKg: l.priceSenPerKg,
        grossSen: l.grossSen, deductionSen: l.deductionSen, finalSen: l.finalSen,
      })),
      grossSen: t.grossSen, deductionSen: t.deductionSen, finalSen: t.finalSen,
      loadingG: t.loadingG, deadG: t.deadG, billableG: t.billableG,
      paidSen: 0, paymentStatus: status, createdMs: Date.now(), createdBy: actor(),
    });
    tx.update(deliveryRef, { status: 'DELIVERED', invoiceId: invoiceRef.id, invoiceNumber: number,
      totalDeadG: t.deadG, finalSen: t.finalSen });
    const done = status === 'PAID';
    tx.update(orderRef, {
      status: done ? 'COMPLETED' : 'DELIVERED',
      statusHistory: hist(o, done ? 'COMPLETED' : 'DELIVERED', `Bil ${number}`),
    });
    auditTx(tx, 'INVOICE_CREATE', invoiceRef.id, { number, finalSen: t.finalSen, deliveryId });
    return { invoiceId: invoiceRef.id, number };
  });
}

export async function recordPayment({ invoiceId, amountSen, method, date, reference = '', remarks = '' }) {
  const invRef = doc(db, 'invoices', invoiceId);
  const payRef = doc(collection(db, 'payments'));
  return runTransaction(db, async (tx) => {
    const iSnap = await tx.get(invRef);
    if (!iSnap.exists()) throw new Error('Bil tidak dijumpai.');
    const inv = iSnap.data();
    const orderRef = doc(db, 'salesOrders', inv.orderId);
    const oSnap = await tx.get(orderRef);
    validatePayment({ amountSen, outstandingSen: inv.finalSen - inv.paidSen, method, date });
    const paid = inv.paidSen + amountSen;
    const status = statusAfterPayment(inv.finalSen, paid);
    tx.set(payRef, {
      invoiceId, invoiceNumber: inv.invoiceNumber, customerId: inv.customerId, customerName: inv.customerName,
      amountSen, method, paymentDate: date, reference: String(reference).trim(), remarks: String(remarks).trim(),
      createdMs: Date.now(), by: actor(),
    });
    tx.update(invRef, { paidSen: paid, paymentStatus: status });
    if (status === 'PAID' && oSnap.exists() && oSnap.data().status === 'DELIVERED') {
      tx.update(orderRef, { status: 'COMPLETED', statusHistory: hist(oSnap.data(), 'COMPLETED', 'Bayaran penuh diterima') });
    }
    auditTx(tx, 'PAYMENT', payRef.id, { invoiceId, amountSen, method });
    return { paid, status };
  });
}
