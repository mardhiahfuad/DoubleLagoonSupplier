import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billDate, num, payBoxLabel, billRows, billSheetHtml } from '../public/admin/js/billsheet.js';

const inv = { invoiceNumber: 'DLS-2026-0004', invoiceDate: '2026-12-05', customerName: 'WIN WIN', destination: '', finalSen: 1682640, paidSen: 0, paymentStatus: 'UNPAID',
  lines: [{ speciesId: 's', sizeId: 'z', loadingG: 442800, deadG: 0, deadQty: 0, billableG: 442800, priceSenPerKg: 3800, finalSen: 1682640, harvestQty: 365 }] };
const esc = (s) => String(s ?? '');

test('tarikh dan nombor gaya bil kertas', () => {
  assert.equal(billDate('2025-09-27'), '27/9/2025');
  assert.equal(num(1682640), '16,826.40');
});
test('contoh bil sebenar: 442.8 kg (365 e) x 38 = 16,826.40', () => {
  const r = billRows(inv, { s: 'Kerapu hybrid' }, { z: '' })[0];
  assert.equal(r.qty, '442.8 kg (365 e)'); assert.equal(r.fish, 'KERAPU HYBRID'); assert.equal(r.price, '38.00'); assert.equal(r.amount, '16,826.40');
});
test('ikan mati: nota ditunjukkan, ekor tolak mati', () => {
  const r = billRows({ lines: [{ ...inv.lines[0], deadG: 5000, deadQty: 3, billableG: 437800 }] }, { s: 'A' }, { z: '1kg' })[0];
  assert.match(r.note, /ikan mati 5 kg/); assert.equal(r.qty, '437.8 kg (362 e)');
});
test('tiada ekor direkod (bil lama): tiada kurungan', () => {
  const r = billRows({ lines: [{ ...inv.lines[0], harvestQty: undefined }] }, { s: 'A' }, { z: '' })[0];
  assert.equal(r.qty, '442.8 kg');
});
test('kotak jenis bayaran', () => {
  assert.equal(payBoxLabel(inv, []), 'KREDIT');
  assert.equal(payBoxLabel({ paymentStatus: 'PARTIAL' }, []), 'SEPARA');
  assert.equal(payBoxLabel({ paymentStatus: 'PAID' }, [{ method: 'CASH' }]), 'TUNAI');
  assert.equal(payBoxLabel({ paymentStatus: 'PAID' }, [{ method: 'ONLINE_TRANSFER' }]), 'PINDAHAN');
  assert.equal(payBoxLabel({ paymentStatus: 'PAID' }, [{ method: 'CASH' }, { method: 'ONLINE_TRANSFER' }]), 'TUNAI/PINDAHAN');
});
test('HTML: baki dipaparkan jika belum selesai', () => {
  const h = billSheetHtml({ inv, pays: [], species: { s: 'A' }, sizes: { z: '' }, header: { name: 'N', owner: 'O', address: 'A', tel: 'T', signer: 'S' }, esc });
  assert.ok(h.includes('Baki RM')); assert.ok(h.includes('16,826.40'));
  const paid = billSheetHtml({ inv: { ...inv, paidSen: inv.finalSen, paymentStatus: 'PAID' }, pays: [{ method: 'CASH' }], species: { s: 'A' }, sizes: { z: '' }, header: { name: 'N', owner: 'O', address: 'A', tel: 'T', signer: 'S' }, esc });
  assert.ok(!paid.includes('Baki RM')); assert.ok(paid.includes('TUNAI'));
});

test('kepala: medan kosong tidak dicetak', () => {
  const h = billSheetHtml({ inv, pays: [], species: { s: 'A' }, sizes: { z: '' }, header: { name: 'DLS', owner: '', address: 'Setiu', tel: '', signer: '' }, esc });
  assert.ok(!h.includes('Tel :')); assert.ok(h.includes('Setiu'));
  const h2 = billSheetHtml({ inv, pays: [], species: { s: 'A' }, sizes: { z: '' }, header: { name: 'DLS', owner: 'Pemilik X', address: 'Setiu', tel: '012', signer: '' }, esc });
  assert.ok(h2.includes('Pemilik X')); assert.ok(h2.includes('Tel : 012'));
});
