import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQty, formatQty, subtotalSen, buildPurchase, supplierPayStatus, validateSupplierPayment,
  validateExpense, countTrips, calcWorkerPayment, validateWorkerPayment, sumInPeriod, isMonth } from '../public/admin/js/costs.js';

test('kuantiti perpuluhan tepat', () => {
  assert.equal(parseQty('2.5'), 2500);
  assert.equal(parseQty('2.5555'), null);
  assert.equal(formatQty(2500), '2.5');
  assert.equal(formatQty(40000), '40');
});

test('subtotal: 25 guni x RM85.50 = RM2,137.50', () => {
  assert.equal(subtotalSen(25000, 8550), 213750);
  assert.equal(subtotalSen(333, 100), 33); // 0.333 x RM1.00 = 33 sen
});

test('pembelian: jumlah semua baris', () => {
  const r = buildPurchase([
    { item: 'Pelet', qtyMilli: 25000, unit: 'bag', unitSen: 8550 },
    { item: 'Jaring', qtyMilli: 2000, unit: 'unit', unitSen: 12000 },
  ]);
  assert.equal(r.totalSen, 213750 + 24000);
});

test('pembelian: tolak data tidak sah', () => {
  assert.throws(() => buildPurchase([]), /sekurang-kurangnya/);
  assert.throws(() => buildPurchase([{ item: '', qtyMilli: 1000, unit: 'kg', unitSen: 100 }]), /nama barang/);
  assert.throws(() => buildPurchase([{ item: 'a', qtyMilli: 0, unit: 'kg', unitSen: 100 }]), /kuantiti/);
  assert.throws(() => buildPurchase([{ item: 'a', qtyMilli: 1000, unit: 'kg', unitSen: -5 }]), /harga/);
  assert.throws(() => buildPurchase([{ item: 'a', qtyMilli: 1000, unit: 'xx', unitSen: 100 }]), /unit/);
});

test('bayaran pembekal: separa, selesai, melebihi baki ditolak', () => {
  assert.equal(supplierPayStatus(1000, 0), 'UNPAID');
  assert.equal(supplierPayStatus(1000, 400), 'PARTIAL');
  assert.equal(supplierPayStatus(1000, 1000), 'PAID');
  assert.equal(validateSupplierPayment({ amountSen: 400, totalSen: 1000, paidSen: 0, date: '2026-12-05' }), 400);
  assert.throws(() => validateSupplierPayment({ amountSen: 700, totalSen: 1000, paidSen: 400, date: '2026-12-05' }), /melebihi/);
  assert.throws(() => validateSupplierPayment({ amountSen: 0, totalSen: 1000, paidSen: 0, date: '2026-12-05' }), /lebih daripada 0/);
  assert.throws(() => validateSupplierPayment({ amountSen: 100, totalSen: 1000, paidSen: 0, date: 'x' }), /Tarikh/);
});

test('perbelanjaan: validasi', () => {
  const ok = { categoryId: 'c', date: '2026-12-05', amountSen: 5000, method: 'CASH', description: 'Minyak' };
  assert.ok(validateExpense(ok));
  assert.throws(() => validateExpense({ ...ok, amountSen: 0 }), /Jumlah/);
  assert.throws(() => validateExpense({ ...ok, categoryId: '' }), /kategori/);
  assert.throws(() => validateExpense({ ...ok, method: 'X' }), /cara/);
  assert.throws(() => validateExpense({ ...ok, description: ' ' }), /keterangan/);
});

test('gaji pekerja: trip x kadar, bulan, kiraan trip', () => {
  assert.equal(calcWorkerPayment({ tripCount: 8, rateSen: 15000 }), 120000);
  assert.throws(() => calcWorkerPayment({ tripCount: 0, rateSen: 100 }), /trip/);
  assert.throws(() => calcWorkerPayment({ tripCount: 2, rateSen: 0 }), /Kadar/);
  assert.ok(isMonth('2026-12')); assert.ok(!isMonth('2026-13'));
  assert.throws(() => validateWorkerPayment({ workerId: 'w', month: '2026-12', tripCount: 1, rateSen: 100, status: 'PAID' }), /tarikh/);
  const ds = [
    { driverId: 'w1', deliveryDate: '2026-12-02', status: 'DELIVERED' },
    { driverId: 'w1', deliveryDate: '2026-12-09', status: 'CANCELLED' },
    { driverId: 'w1', deliveryDate: '2026-11-30', status: 'DELIVERED' },
    { driverId: 'w2', deliveryDate: '2026-12-03', status: 'DELIVERED' },
  ];
  assert.equal(countTrips(ds, 'w1', '2026-12'), 1);
});

test('jumlah dalam tempoh', () => {
  const rows = [{ d: '2026-12-01', a: 100 }, { d: '2026-12-31', a: 50 }, { d: '2026-11-30', a: 999 }, { d: 'bad', a: 5 }];
  assert.equal(sumInPeriod(rows, 'd', 'a', '2026-12-01', '2026-12-31'), 150);
});
