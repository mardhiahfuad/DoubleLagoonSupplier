import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyMovement } from '../public/admin/js/stock.js';

test('tambah dan kurang stok', () => {
  assert.equal(applyMovement(100, 'STOCK_IN', 50), 150);
  assert.equal(applyMovement(100, 'MORTALITY', 3), 97);
  assert.equal(applyMovement(100, 'HARVEST', 100), 0);
});

test('tidak boleh jadi negatif', () => {
  assert.throws(() => applyMovement(10, 'MORTALITY', 11), /tidak mencukupi/);
});

test('kuantiti mesti integer > 0', () => {
  assert.throws(() => applyMovement(10, 'MORTALITY', 0));
  assert.throws(() => applyMovement(10, 'MORTALITY', -2));
  assert.throws(() => applyMovement(10, 'MORTALITY', 1.5));
  assert.throws(() => applyMovement(10, 'MORTALITY', NaN));
});

test('pelarasan wajib ada sebab', () => {
  assert.throws(() => applyMovement(10, 'ADJUST_DOWN', 1), /Sebab/);
  assert.throws(() => applyMovement(10, 'ADJUST_UP', 1, ' '), /Sebab/);
  assert.equal(applyMovement(10, 'ADJUST_UP', 1, 'Salah kira'), 11);
});

test('jenis tidak sah', () => {
  assert.throws(() => applyMovement(10, 'XYZ', 1), /tidak sah/);
});
