import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canTransition, validateItem, validateOrder, missingPrices, availableStock } from '../public/admin/js/orders.js';

const item = (o = {}) => ({ speciesId: 's1', sizeId: 'z1', requestedQty: 100, requestedWeightG: null, ...o });
const order = (o = {}) => ({ customerId: 'c1', requestedDeliveryDate: '2026-12-10', items: [item()], ...o });

test('aliran status', () => {
  assert.equal(canTransition('PENDING', 'CONFIRMED'), true);
  assert.equal(canTransition('PENDING', 'CANCELLED'), true);
  assert.equal(canTransition('CONFIRMED', 'CANCELLED'), true);
  assert.equal(canTransition('HARVESTED', 'CANCELLED'), false); // stok sudah bergerak
  assert.equal(canTransition('PENDING', 'DELIVERED'), false);
  assert.equal(canTransition('CANCELLED', 'CONFIRMED'), false);
  assert.equal(canTransition('COMPLETED', 'CANCELLED'), false);
});

test('baris mesti ada ekor atau berat', () => {
  assert.doesNotThrow(() => validateItem(item()));
  assert.doesNotThrow(() => validateItem(item({ requestedQty: null, requestedWeightG: 50000 })));
  assert.throws(() => validateItem(item({ requestedQty: null })), /ekor atau berat/);
  assert.throws(() => validateItem(item({ requestedQty: 0 })), /lebih daripada 0/);
  assert.throws(() => validateItem(item({ requestedQty: 2.5 })));
  assert.throws(() => validateItem(item({ requestedQty: NaN })));
  assert.throws(() => validateItem(item({ requestedQty: null, requestedWeightG: -5 })));
  assert.throws(() => validateItem(item({ speciesId: '' })), /spesies/);
});

test('pesanan sah', () => {
  assert.doesNotThrow(() => validateOrder(order(), '2026-12-03'));
  assert.doesNotThrow(() => validateOrder(order({ requestedDeliveryDate: '2026-12-03' }), '2026-12-03'));
});

test('pesanan tidak sah', () => {
  assert.throws(() => validateOrder(order({ customerId: '' }), '2026-12-03'), /pelanggan/);
  assert.throws(() => validateOrder(order({ requestedDeliveryDate: '' }), '2026-12-03'), /tarikh/);
  assert.throws(() => validateOrder(order({ requestedDeliveryDate: '2026-12-02' }), '2026-12-03'), /sebelum hari ini/);
  assert.throws(() => validateOrder(order({ items: [] }), '2026-12-03'), /sekurang-kurangnya/);
  assert.throws(() => validateOrder(order({ items: [item(), item()] }), '2026-12-03'), /dua kali/);
});

test('missingPrices: harga ikut pelanggan, spesies, saiz dan tarikh', () => {
  const prices = [{ id: 'p', customerId: 'c1', speciesId: 's1', sizeId: 'z1', priceSen: 2000,
    effectiveFrom: '2026-12-01', effectiveUntil: null, isActive: true }];
  const items = [item(), item({ sizeId: 'z2' })];
  const miss = missingPrices(items, prices, 'c1', '2026-12-05');
  assert.equal(miss.length, 1);
  assert.equal(miss[0].sizeId, 'z2');
  assert.equal(missingPrices([item()], prices, 'c1', '2026-11-30').length, 1); // belum berkuat kuasa
  assert.equal(missingPrices([item()], prices, 'c2', '2026-12-05').length, 1); // pelanggan lain
});

test('availableStock jumlah batch aktif yang sepadan sahaja', () => {
  const batches = [
    { status: 'ACTIVE', speciesId: 's1', sizeId: 'z1', currentQty: 300, cageCode: 'C07' },
    { status: 'ACTIVE', speciesId: 's1', sizeId: 'z1', currentQty: 200, cageCode: 'C03' },
    { status: 'ACTIVE', speciesId: 's1', sizeId: 'z2', currentQty: 999, cageCode: 'C09' },
    { status: 'CLOSED', speciesId: 's1', sizeId: 'z1', currentQty: 50, cageCode: 'C01' },
    { status: 'ACTIVE', speciesId: 's1', sizeId: 'z1', currentQty: 0, cageCode: 'C02' },
  ];
  const r = availableStock(batches, 's1', 'z1');
  assert.equal(r.qty, 500);
  assert.deepEqual(r.cages, ['C03', 'C07']);
  assert.deepEqual(availableStock(batches, 's9', 'z1'), { qty: 0, cages: [] });
});
