import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calcBilling, parseKg, parseRM, formatRM, formatKg, paymentStatus } from '../public/admin/js/money.js';

test('contoh disahkan: 100kg, mati 5kg, RM20/kg => 95kg, potong RM100, bil RM1,900', () => {
  const r = calcBilling({ loadingG: parseKg('100'), deadG: parseKg('5'), priceSenPerKg: parseRM('20') });
  assert.equal(r.billableG, 95000);
  assert.equal(r.grossSen, 200000);
  assert.equal(r.deductionSen, 10000);
  assert.equal(r.finalSen, 190000);
  assert.equal(formatRM(r.finalSen), 'RM1,900.00');
  assert.equal(formatKg(r.billableG), '95 kg');
});

test('tiada ikan mati', () => {
  const r = calcBilling({ loadingG: 50500, deadG: 0, priceSenPerKg: 1850 });
  assert.equal(r.finalSen, r.grossSen);
  assert.equal(r.deductionSen, 0);
});

test('gross = potongan + bil akhir (decimal tidak hanyut)', () => {
  const r = calcBilling({ loadingG: parseKg('37.35'), deadG: parseKg('1.2'), priceSenPerKg: parseRM('23.45') });
  assert.equal(r.billableG, 36150);
  assert.equal(r.grossSen, 87586); // 37.35 x 23.45 = 875.8575
  assert.equal(r.deductionSen, 2814); // 1.2 x 23.45 = 28.14
  assert.equal(r.finalSen, 84772); // 36.15 x 23.45 = 847.7175
});

test('tolak berat ikan mati negatif', () => {
  assert.throws(() => calcBilling({ loadingG: 100000, deadG: -1, priceSenPerKg: 2000 }), /negatif/);
});

test('tolak berat ikan mati melebihi muatan', () => {
  assert.throws(() => calcBilling({ loadingG: 100000, deadG: 100001, priceSenPerKg: 2000 }), /melebihi/);
});

test('boleh mati = semua muatan (bil RM0)', () => {
  const r = calcBilling({ loadingG: 100000, deadG: 100000, priceSenPerKg: 2000 });
  assert.equal(r.finalSen, 0);
});

test('tolak muatan sifar, harga sifar, bukan integer', () => {
  assert.throws(() => calcBilling({ loadingG: 0, deadG: 0, priceSenPerKg: 2000 }));
  assert.throws(() => calcBilling({ loadingG: 1000, deadG: 0, priceSenPerKg: 0 }));
  assert.throws(() => calcBilling({ loadingG: 10.5, deadG: 0, priceSenPerKg: 2000 }));
});

test('parse input', () => {
  assert.equal(parseRM('20'), 2000);
  assert.equal(parseRM('20.5'), 2050);
  assert.equal(parseRM('1,234.56'), 123456);
  assert.equal(parseRM('20.555'), null);
  assert.equal(parseRM('abc'), null);
  assert.equal(parseRM('-5'), null);
  assert.equal(parseKg('95.5'), 95500);
  assert.equal(parseKg('0.001'), 1);
  assert.equal(parseKg('1.2345'), null);
});

test('status bayaran dan baki', () => {
  assert.equal(paymentStatus(190000, 0), 'UNPAID');
  assert.equal(paymentStatus(190000, 50000), 'PARTIAL');
  assert.equal(paymentStatus(190000, 190000), 'PAID');
});
