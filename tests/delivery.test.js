import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDeliveryLines, computeInvoice, invoiceNumber, validatePayment, statusAfterPayment } from '../public/admin/js/delivery.js';
import { parseKg, parseRM, formatRM } from '../public/admin/js/money.js';

const line = (o = {}) => ({ harvestId: 'h1', speciesId: 's1', sizeId: 'z1', cageCode: 'C01',
  loadingG: parseKg('100'), priceSenPerKg: parseRM('20'), ...o });

test('contoh PDF: 100kg, mati 5kg, RM20/kg => bil RM1,900', () => {
  const r = computeInvoice([line()], [{ deadG: parseKg('5'), deadQty: 3 }]);
  assert.equal(r.lines[0].billableG, 95000);
  assert.equal(r.totals.grossSen, 200000);
  assert.equal(r.totals.deductionSen, 10000);
  assert.equal(r.totals.finalSen, 190000);
  assert.equal(formatRM(r.totals.finalSen), 'RM1,900.00');
  assert.equal(r.lines[0].deadQty, 3);
});

test('tiada input ikan mati = tiada potongan', () => {
  const r = computeInvoice([line()], []);
  assert.equal(r.totals.deductionSen, 0);
  assert.equal(r.totals.finalSen, r.totals.grossSen);
});

test('banyak baris dijumlahkan', () => {
  const lines = [line(), line({ harvestId: 'h2', loadingG: parseKg('50'), priceSenPerKg: parseRM('30') })];
  const r = computeInvoice(lines, [{ deadG: 0 }, { deadG: parseKg('2') }]);
  assert.equal(r.totals.loadingG, 150000);
  assert.equal(r.totals.deadG, 2000);
  assert.equal(r.totals.finalSen, 200000 + 144000); // 100x20 + 48x30
});

test('tolak ikan mati negatif atau melebihi muatan', () => {
  assert.throws(() => computeInvoice([line()], [{ deadG: -1 }]), /negatif/);
  assert.throws(() => computeInvoice([line()], [{ deadG: 100001 }]), /melebihi/);
});

test('kasar - potongan = muktamad sentiasa tepat (rawak)', () => {
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let i = 0; i < 2000; i++) {
    const loadingG = 1 + rnd(500000);
    const deadG = rnd(loadingG + 1);
    const priceSenPerKg = 1 + rnd(9000);
    const r = computeInvoice([{ loadingG, priceSenPerKg }], [{ deadG }]);
    const t = r.totals;
    assert.equal(t.grossSen - t.deductionSen, t.finalSen);
    const exactDeduction = Math.floor((deadG * priceSenPerKg + 500) / 1000);
    assert.ok(Math.abs(t.deductionSen - exactDeduction) <= 1);
  }
});

test('baris penghantaran dibina daripada tuaian dan harga dikunci', () => {
  const items = [{ id: 'i1', priceSenPerKgSnapshot: 2050 }];
  const hs = [{ id: 'h1', orderItemId: 'i1', speciesId: 's1', sizeId: 'z1', cageCode: 'C01', loadingWeightG: 95500 }];
  const l = buildDeliveryLines(hs, items);
  assert.equal(l[0].priceSenPerKg, 2050);
  assert.equal(l[0].loadingG, 95500);
});

test('baris penghantaran ditolak jika tiada tuaian atau harga belum dikunci', () => {
  assert.throws(() => buildDeliveryLines([], []), /tuaian/);
  assert.throws(() => buildDeliveryLines([{ id: 'h', orderItemId: 'i1' }], [{ id: 'i1', priceSenPerKgSnapshot: null }]), /dikunci/);
  assert.throws(() => buildDeliveryLines([{ id: 'h', orderItemId: 'xx' }], []), /dikunci/);
});

test('nombor bil', () => {
  assert.equal(invoiceNumber(2026, 1), 'DLS-2026-0001');
  assert.equal(invoiceNumber(2026, 123), 'DLS-2026-0123');
});

test('bayaran: jumlah positif, tidak melebihi baki, kaedah dan tarikh sah', () => {
  const ok = { amountSen: 50000, outstandingSen: 190000, method: 'CASH', date: '2026-12-05' };
  assert.doesNotThrow(() => validatePayment(ok));
  assert.doesNotThrow(() => validatePayment({ ...ok, amountSen: 190000 }));
  assert.throws(() => validatePayment({ ...ok, amountSen: 0 }));
  assert.throws(() => validatePayment({ ...ok, amountSen: -5 }));
  assert.throws(() => validatePayment({ ...ok, amountSen: 10.5 }));
  assert.throws(() => validatePayment({ ...ok, amountSen: 190001 }), /melebihi/);
  assert.throws(() => validatePayment({ ...ok, method: 'KAD' }), /kaedah/);
  assert.throws(() => validatePayment({ ...ok, date: 'semalam' }), /tarikh/i);
});

test('status bayaran: separa kemudian selesai, bil RM0 dianggap selesai', () => {
  assert.equal(statusAfterPayment(190000, 50000), 'PARTIAL');
  assert.equal(statusAfterPayment(190000, 190000), 'PAID');
  assert.equal(statusAfterPayment(0, 0), 'PAID');
});

test('bilangan ikan mati mesti sah (pepijat -99 ekor)', () => {
  const l = line({ harvestQty: 200 });
  assert.throws(() => computeInvoice([l], [{ deadG: 0, deadQty: -99 }]), /nombor bulat/);
  assert.throws(() => computeInvoice([l], [{ deadG: 1000, deadQty: 1.5 }]), /nombor bulat/);
  assert.throws(() => computeInvoice([l], [{ deadG: 1000, deadQty: NaN }]), /nombor bulat/);
  assert.throws(() => computeInvoice([l], [{ deadG: 1000, deadQty: 201 }]), /melebihi/);
  assert.throws(() => computeInvoice([l], [{ deadG: 0, deadQty: 3 }]), /berat ikan mati 0/);
  assert.doesNotThrow(() => computeInvoice([l], [{ deadG: 1000, deadQty: 200 }]));
  assert.doesNotThrow(() => computeInvoice([l], [{ deadG: 0, deadQty: 0 }]));
  assert.doesNotThrow(() => computeInvoice([l], [{ deadG: 1000 }])); // ekor tidak wajib
});

test('data lama tanpa harvestQty masih diterima', () => {
  assert.doesNotThrow(() => computeInvoice([line()], [{ deadG: 1000, deadQty: 5 }]));
});

test('buildDeliveryLines bawa bilangan dituai', () => {
  const l = buildDeliveryLines(
    [{ id: 'h1', orderItemId: 'i1', quantity: 120, loadingWeightG: 95000 }],
    [{ id: 'i1', priceSenPerKgSnapshot: 2000 }]);
  assert.equal(l[0].harvestQty, 120);
});
