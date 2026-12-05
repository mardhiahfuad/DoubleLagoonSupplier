import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodRange, inRange, estimateProfit, groupSum, salesLines, csvCell, toCsv, senPlain } from '../public/admin/js/reports.js';

test('tempoh', () => {
  assert.deepEqual(periodRange('month', '2026-12-05'), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(periodRange('year', '2026-12-05'), { from: '2026-01-01', to: '2026-12-31' });
  assert.deepEqual(periodRange('day', '2026-12-05'), { from: '2026-12-05', to: '2026-12-05' });
  assert.throws(() => periodRange('week', '2026-12-05'));
  assert.throws(() => periodRange('day', 'bad'));
  assert.ok(inRange('2026-12-31', '2026-12-01', '2026-12-31'));
  assert.ok(!inRange('2027-01-01', '2026-12-01', '2026-12-31'));
});

test('anggaran untung', () => {
  const r = estimateProfit({ salesSen: 500000, purchasesSen: 200000, expensesSen: 50000, workerSen: 30000 });
  assert.equal(r.costSen, 280000); assert.equal(r.profitSen, 220000);
  assert.equal(estimateProfit({ salesSen: 0, purchasesSen: 100, expensesSen: 0, workerSen: 0 }).profitSen, -100);
});

test('kumpul jumlah', () => {
  const g = groupSum([{ c: 'A', s: 100 }, { c: 'B', s: 500 }, { c: 'A', s: 200 }], (r) => r.c, (r) => r.s);
  assert.deepEqual(g, [{ key: 'B', count: 1, sen: 500 }, { key: 'A', count: 2, sen: 300 }]);
});

test('baris jualan ikut tempoh', () => {
  const inv = [
    { invoiceDate: '2026-12-02', invoiceNumber: 'DLS-2026-0002', customerName: 'X', lines: [{ speciesId: 's', sizeId: 'z', cageCode: 'C01', loadingG: 100000, deadG: 5000, billableG: 95000, priceSenPerKg: 2000, deductionSen: 10000, finalSen: 190000 }] },
    { invoiceDate: '2026-11-02', invoiceNumber: 'DLS-2026-0001', customerName: 'Y', lines: [{ finalSen: 1 }] },
  ];
  const r = salesLines(inv, '2026-12-01', '2026-12-31', { species: { s: 'Siakap' }, sizes: { z: '1kg' } });
  assert.equal(r.length, 1); assert.equal(r[0].species, 'Siakap'); assert.equal(r[0].finalSen, 190000);
});

test('CSV: petikan, koma, elak formula, BOM', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=SUM(A1)'), "'=SUM(A1)");
  assert.equal(csvCell(-5), '-5'); // nombor negatif tidak diubah
  assert.equal(csvCell(null), '');
  assert.ok(toCsv([['a', 'b'], [1, 2]]).startsWith('﻿a,b\r\n1,2'));
  assert.equal(senPlain(190000), '1900.00'); assert.equal(senPlain(-5), '-0.05');
});
