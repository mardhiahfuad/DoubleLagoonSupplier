import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planGrade } from '../public/admin/js/grading.js';
import { applyMovement } from '../public/admin/js/stock.js';

const batch = { status: 'ACTIVE', currentQty: 100, sizeId: 'z1' };
const empty = { id: 'c2', status: 'AVAILABLE', activeBatchId: null };
const base = { batch, cageId: 'c1', qty: 40, newSizeId: 'z2', target: empty, date: '2026-12-05' };

test('sebahagian ke kolam kosong: baki kekal', () => {
  assert.deepEqual(planGrade(base), { all: false, sameCage: false, remaining: 60 });
});
test('semua ke kolam sama (tukar saiz di tempat)', () => {
  assert.deepEqual(planGrade({ ...base, qty: 100, target: null }), { all: true, sameCage: true, remaining: 0 });
});
test('semua ke kolam kosong lain', () => {
  assert.equal(planGrade({ ...base, qty: 100 }).all, true);
});
test('sebahagian ke kolam sama ditolak (campur saiz)', () => {
  assert.throws(() => planGrade({ ...base, target: null }), /kolam kosong yang lain/);
  assert.throws(() => planGrade({ ...base, target: { id: 'c1' } }), /kolam kosong yang lain/);
});
test('kolam sasaran berisi atau penyelenggaraan ditolak', () => {
  assert.throws(() => planGrade({ ...base, target: { id: 'c3', status: 'OCCUPIED', activeBatchId: 'b' } }), /bukan kolam kosong/);
  assert.throws(() => planGrade({ ...base, target: { id: 'c3', status: 'MAINTENANCE', activeBatchId: null } }), /bukan kolam kosong/);
});
test('validasi lain', () => {
  assert.throws(() => planGrade({ ...base, qty: 101 }), /tidak mencukupi/);
  assert.throws(() => planGrade({ ...base, qty: 0 }), /lebih daripada 0/);
  assert.throws(() => planGrade({ ...base, qty: 1.5 }), /nombor bulat/);
  assert.throws(() => planGrade({ ...base, newSizeId: 'z1' }), /sama/);
  assert.throws(() => planGrade({ ...base, newSizeId: '' }), /saiz baharu/);
  assert.throws(() => planGrade({ ...base, batch: { ...batch, status: 'CLOSED' } }), /tidak aktif/);
  assert.throws(() => planGrade({ ...base, date: 'x' }), /Tarikh/);
});
test('jenis gred tidak boleh dipakai sebagai pergerakan biasa', () => {
  assert.throws(() => applyMovement(10, 'GRADE_OUT', 1), /tidak sah/);
  assert.equal(applyMovement(10, 'MORTALITY', 1), 9);
});
