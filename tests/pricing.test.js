import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPrice, planPriceChange, isDate, dayBefore } from '../public/admin/js/pricing.js';

const base = { customerId: 'c1', speciesId: 's1', sizeId: 'z1' };
const P = (id, from, until, priceSen, extra = {}) =>
  ({ id, ...base, effectiveFrom: from, effectiveUntil: until, priceSen, isActive: true, ...extra });

test('tarikh sah dan hari sebelum', () => {
  assert.equal(isDate('2026-12-03'), true);
  assert.equal(isDate('2026-02-30'), false);
  assert.equal(isDate('3/12/2026'), false);
  assert.equal(dayBefore('2026-12-01'), '2026-11-30');
  assert.equal(dayBefore('2027-01-01'), '2026-12-31');
});

test('findPrice ikut tarikh, termasuk sempadan', () => {
  const list = [P('a', '2026-01-01', '2026-06-30', 2000), P('b', '2026-07-01', null, 2200)];
  assert.equal(findPrice(list, { ...base, date: '2026-06-30' }).priceSen, 2000);
  assert.equal(findPrice(list, { ...base, date: '2026-07-01' }).priceSen, 2200);
  assert.equal(findPrice(list, { ...base, date: '2030-01-01' }).priceSen, 2200);
});

test('findPrice return null jika tiada harga', () => {
  const list = [P('a', '2026-01-01', null, 2000)];
  assert.equal(findPrice(list, { ...base, date: '2025-12-31' }), null);
  assert.equal(findPrice(list, { ...base, sizeId: 'lain', date: '2026-05-01' }), null);
  assert.equal(findPrice(list, { ...base, customerId: 'c2', date: '2026-05-01' }), null);
  assert.equal(findPrice([], { ...base, date: '2026-05-01' }), null);
});

test('findPrice abaikan rekod arkib', () => {
  const list = [P('a', '2026-01-01', null, 2000, { isActive: false })];
  assert.equal(findPrice(list, { ...base, date: '2026-05-01' }), null);
});

test('harga pertama: tiada apa ditutup', () => {
  const r = planPriceChange([], { ...base, priceSen: 2050, effectiveFrom: '2026-12-03' });
  assert.deepEqual(r.toClose, []);
  assert.equal(r.record.priceSen, 2050);
  assert.equal(r.record.effectiveUntil, null);
});

test('tukar harga: rekod terbuka ditutup sehari sebelum, harga lama kekal', () => {
  const existing = [P('a', '2026-01-01', null, 2000)];
  const r = planPriceChange(existing, { ...base, priceSen: 2300, effectiveFrom: '2026-12-10' });
  assert.deepEqual(r.toClose, [{ id: 'a', effectiveUntil: '2026-12-09' }]);
  assert.equal(r.record.effectiveFrom, '2026-12-10');
});

test('tolak tarikh sama atau lebih awal daripada harga sedia ada (elak pertindihan)', () => {
  const existing = [P('a', '2026-12-10', null, 2000)];
  assert.throws(() => planPriceChange(existing, { ...base, priceSen: 2300, effectiveFrom: '2026-12-10' }), /bermula pada atau selepas/);
  assert.throws(() => planPriceChange(existing, { ...base, priceSen: 2300, effectiveFrom: '2026-12-01' }), /bermula pada atau selepas/);
});

test('harga untuk spesies/saiz lain tidak terjejas', () => {
  const existing = [P('a', '2026-01-01', null, 2000, { sizeId: 'z2' })];
  const r = planPriceChange(existing, { ...base, priceSen: 2300, effectiveFrom: '2026-12-10' });
  assert.deepEqual(r.toClose, []);
});

test('tolak harga dan tarikh tidak sah', () => {
  assert.throws(() => planPriceChange([], { ...base, priceSen: 0, effectiveFrom: '2026-12-10' }));
  assert.throws(() => planPriceChange([], { ...base, priceSen: 20.5, effectiveFrom: '2026-12-10' }));
  assert.throws(() => planPriceChange([], { ...base, priceSen: 2000, effectiveFrom: 'esok' }));
  assert.throws(() => planPriceChange([], { ...base, speciesId: '', priceSen: 2000, effectiveFrom: '2026-12-10' }));
});
