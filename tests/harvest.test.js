import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateHarvest, allItemsComplete } from '../public/admin/js/harvest.js';

const batch = (o = {}) => ({ id: 'b1', status: 'ACTIVE', speciesId: 's1', sizeId: 'z1', currentQty: 500, ...o });
const item = (o = {}) => ({ id: 'i1', speciesId: 's1', sizeId: 'z1', harvestComplete: false, ...o });

test('tuaian sah: pulangkan baki baharu', () => {
  assert.equal(validateHarvest({ batch: batch(), item: item(), qty: 120, loadingG: 95000 }), 380);
  assert.equal(validateHarvest({ batch: batch(), item: item(), qty: 500, loadingG: 1 }), 0);
});

test('tuaian tidak boleh melebihi stok', () => {
  assert.throws(() => validateHarvest({ batch: batch(), item: item(), qty: 501, loadingG: 1000 }), /tidak mencukupi/);
});

test('bilangan dan berat mesti sah', () => {
  assert.throws(() => validateHarvest({ batch: batch(), item: item(), qty: 0, loadingG: 1000 }));
  assert.throws(() => validateHarvest({ batch: batch(), item: item(), qty: 2.5, loadingG: 1000 }));
  assert.throws(() => validateHarvest({ batch: batch(), item: item(), qty: 10, loadingG: 0 }), /berat muatan/i);
  assert.throws(() => validateHarvest({ batch: batch(), item: item(), qty: 10, loadingG: -5 }));
  assert.throws(() => validateHarvest({ batch: batch(), item: item(), qty: 10, loadingG: 1.5 }));
});

test('batch mesti aktif dan sepadan spesies/saiz', () => {
  assert.throws(() => validateHarvest({ batch: batch({ status: 'CLOSED' }), item: item(), qty: 1, loadingG: 1000 }), /aktif/);
  assert.throws(() => validateHarvest({ batch: batch({ sizeId: 'z2' }), item: item(), qty: 1, loadingG: 1000 }), /tidak sepadan/);
  assert.throws(() => validateHarvest({ batch: batch({ speciesId: 's2' }), item: item(), qty: 1, loadingG: 1000 }), /tidak sepadan/);
  assert.throws(() => validateHarvest({ batch: null, item: item(), qty: 1, loadingG: 1000 }));
});

test('baris yang sudah siap tidak boleh dituai lagi', () => {
  assert.throws(() => validateHarvest({ batch: batch(), item: item({ harvestComplete: true }), qty: 1, loadingG: 1000 }), /sudah ditanda/);
});

test('allItemsComplete', () => {
  const items = [item({ id: 'a', harvestComplete: true }), item({ id: 'b' })];
  assert.equal(allItemsComplete(items, 'b', true), true);
  assert.equal(allItemsComplete(items, 'b', false), false);
  assert.equal(allItemsComplete([item({ id: 'a' }), item({ id: 'b' })], 'a', true), false);
});
