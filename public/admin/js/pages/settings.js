import { db } from '../firebase.js';
import { collection, doc, getDocs, writeBatch, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { SPECIES, SIZES, EXPENSE_CATEGORIES, VEHICLES, cageCodes } from '../seed.js';

export async function render(el) {
  el.innerHTML = `
    <h1>Tetapan</h1>
    <div class="card">
      <h2>Muat data awal</h2>
      <p>Cipta kolam C01-C60, spesies ikan, kategori saiz, kategori perbelanjaan dan 5 kenderaan.
         Selamat ditekan sekali sahaja; data sedia ada tidak ditimpa.</p>
      <p class="muted">Nama saiz dan nombor plat ialah contoh; ubah selepas pemilik mengesahkan.</p>
      <button id="seed">Muat data awal</button>
      <div id="out" role="status"></div>
    </div>`;
  const out = el.querySelector('#out');
  el.querySelector('#seed').addEventListener('click', async (ev) => {
    if (!confirm('Muat data awal sekarang?')) return;
    ev.target.disabled = true;
    try {
      const n = await seed();
      out.innerHTML = `<div class="msg ok">Siap. ${n} rekod baru dicipta.</div>`;
    } catch (e) {
      console.error(e);
      out.innerHTML = `<div class="msg err">Gagal: ${e.message}</div>`;
    } finally {
      ev.target.disabled = false;
    }
  });
}

async function existingKeys(col, key) {
  const snap = await getDocs(collection(db, col));
  return new Set(snap.docs.map((d) => d.data()[key]));
}

async function seed() {
  const [cages, species, sizes, cats, vehicles] = await Promise.all([
    existingKeys('cages', 'code'), existingKeys('fishSpecies', 'name'),
    existingKeys('sizeCategories', 'name'), existingKeys('expenseCategories', 'name'),
    existingKeys('vehicles', 'registration'),
  ]);
  const ops = [];
  const add = (col, data) => ops.push([doc(collection(db, col)), { ...data, createdAt: serverTimestamp() }]);

  cageCodes().filter((c) => !cages.has(c)).forEach((code) =>
    add('cages', { code, status: 'AVAILABLE', activeBatchId: null, location: 'Kampung Gong Batu, Setiu' }));
  SPECIES.filter((s) => !species.has(s)).forEach((name) => add('fishSpecies', { name, isActive: true }));
  SIZES.filter((s) => !sizes.has(s)).forEach((name) => add('sizeCategories', { name, isActive: true }));
  EXPENSE_CATEGORIES.filter((c) => !cats.has(c)).forEach((name) => add('expenseCategories', { name }));
  VEHICLES.filter(([r]) => !vehicles.has(r)).forEach(([registration, type]) =>
    add('vehicles', { registration, type, status: 'AVAILABLE' }));

  for (let i = 0; i < ops.length; i += 400) { // had 500 per batch
    const b = writeBatch(db);
    ops.slice(i, i + 400).forEach(([ref, data]) => b.set(ref, data));
    await b.commit();
  }
  return ops.length;
}
