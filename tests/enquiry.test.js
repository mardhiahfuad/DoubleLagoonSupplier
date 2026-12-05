import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEnquiry, waLink } from '../public/js/enquiry.js';

const T = '2026-12-04';
const ok = (o = {}) => ({ name: 'Ali', phone: '012-3456789', ...o });

test('pertanyaan minimum sah', () => {
  assert.deepEqual(buildEnquiry(ok(), T), { name: 'Ali', phone: '012-3456789', status: 'BARU' });
});

test('medan pilihan disertakan dan dipangkas', () => {
  const d = buildEnquiry(ok({ species: ' Siakap ', estimate: '50 kg', destination: 'Setiu', remarks: ' hi ', deliveryDate: '2026-12-10' }), T);
  assert.equal(d.species, 'Siakap');
  assert.equal(d.remarks, 'hi');
  assert.equal(d.deliveryDate, '2026-12-10');
});

test('hanya kunci yang dibenarkan peraturan Firebase', () => {
  const allowed = new Set(['name', 'phone', 'species', 'estimate', 'deliveryDate', 'destination', 'remarks', 'createdAt', 'status']);
  const d = buildEnquiry(ok({ species: 'a', estimate: 'b', destination: 'c', remarks: 'd', deliveryDate: '2026-12-10', website: 'spam', extra: 'x' }), T);
  Object.keys(d).forEach((k) => assert.ok(allowed.has(k), k));
});

test('nama dan telefon wajib dan sah', () => {
  assert.throws(() => buildEnquiry(ok({ name: '  ' }), T), /nama/i);
  assert.throws(() => buildEnquiry(ok({ name: 'a'.repeat(101) }), T), /panjang/);
  assert.throws(() => buildEnquiry(ok({ phone: '' }), T), /telefon/);
  assert.throws(() => buildEnquiry(ok({ phone: 'abc' }), T), /telefon/);
  assert.throws(() => buildEnquiry(ok({ phone: '12345' }), T), /telefon/);
  assert.doesNotThrow(() => buildEnquiry(ok({ phone: '+60 12-345 6789' }), T));
});

test('catatan dan tarikh dihadkan', () => {
  assert.throws(() => buildEnquiry(ok({ remarks: 'x'.repeat(1001) }), T), /panjang/);
  assert.doesNotThrow(() => buildEnquiry(ok({ remarks: 'x'.repeat(1000) }), T));
  assert.throws(() => buildEnquiry(ok({ deliveryDate: '2026-12-03' }), T), /sebelum/);
  assert.throws(() => buildEnquiry(ok({ deliveryDate: 'esok' }), T), /tidak sah/);
  assert.doesNotThrow(() => buildEnquiry(ok({ deliveryDate: T }), T));
});

test('pautan WhatsApp', () => {
  assert.equal(waLink('012-3456789'), 'https://wa.me/60123456789');
  assert.equal(waLink('+60 12-345 6789'), 'https://wa.me/60123456789');
  assert.equal(waLink('60123456789'), 'https://wa.me/60123456789');
  assert.equal(waLink('abc'), null);
  assert.equal(waLink('+65 9123 4567'), null);
});
