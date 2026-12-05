import { db } from '../firebase.js';
import { session, esc } from '../app.js';
import { collection, doc, getDoc, getDocs, setDoc, writeBatch, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { SPECIES, SIZES, EXPENSE_CATEGORIES, VEHICLES, cageCodes } from '../seed.js';

// Senarai yang boleh diurus. Rekod tidak dipadam; hanya dinyahaktifkan supaya sejarah kekal.
const SECTIONS = [
  { col: 'fishSpecies', title: 'Spesies ikan', key: 'name', label: 'Nama spesies' },
  { col: 'sizeCategories', title: 'Kategori saiz', key: 'name', label: 'Nama saiz (contoh: 500g, 1kg)' },
  { col: 'vehicles', title: 'Kenderaan', key: 'registration', label: 'No. plat / nama',
    typeKey: 'type', types: { HILUX: 'Hilux', LORRY: 'Lori' } },
  { col: 'workers', title: 'Pekerja / pemandu', key: 'name', label: 'Nama', phone: true,
    typeKey: 'workerType', types: { FAMILY: 'Keluarga', PAID_WORKER: 'Pekerja bergaji' } },
  { col: 'expenseCategories', title: 'Kategori perbelanjaan', key: 'name', label: 'Nama kategori' },
];

const actor = () => ({ uid: session.user.uid, name: session.profile.fullName || session.user.email });
const audit = (b, action, ref, details) =>
  b.set(doc(collection(db, 'auditLogs')), { action, ref, details, by: actor(), at: serverTimestamp() });
const typeOpts = (types, sel) => Object.entries(types).map(([k, v]) =>
  `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(v)}</option>`).join('');
const note = (box, text, ok = false) => {
  box.innerHTML = `<div class="msg ${ok ? 'ok' : 'err'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</div>`;
};

/** Salin senarai spesies aktif ke laman awam (publicContent/home). Laman awam tidak boleh baca data dalaman. */
async function syncPublic() {
  const snap = await getDocs(collection(db, 'fishSpecies'));
  const species = snap.docs.map((d) => d.data()).filter((r) => r.isActive !== false)
    .map((r) => String(r.name ?? '').trim()).filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
  await setDoc(doc(db, 'publicContent', 'home'), { species, updatedAt: serverTimestamp() }, { merge: true });
  return species.length;
}

export async function render(el) {
  const data = {};
  await Promise.all(SECTIONS.map(async (s) => {
    const snap = await getDocs(collection(db, s.col));
    data[s.col] = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => String(a[s.key] ?? '').localeCompare(String(b[s.key] ?? '')));
  }));

  let pubPhone = '';
  try { const h = await getDoc(doc(db, 'publicContent', 'home')); pubPhone = h.exists() ? (h.data().phone ?? '') : ''; } catch { /* abaikan */ }
  el.innerHTML = `<h1>Tetapan</h1>
    <p class="muted">Tukar nama di sini selamat: batch, harga dan pesanan lama masih merujuk rekod yang sama. Item yang dinyahaktifkan tidak muncul dalam pilihan baharu tetapi sejarah kekal.</p>
    ${SECTIONS.map((s) => `
    <div class="card" data-col="${s.col}">
      <h2>${esc(s.title)}</h2>
      ${data[s.col].map((r) => `
        <div class="itemrow card" data-id="${esc(r.id)}">
          <label>${esc(s.label)}</label>
          <input class="k" value="${esc(r[s.key])}" maxlength="100">
          ${s.phone ? `<label>Telefon (pilihan)</label><input class="ph" value="${esc(r.phone ?? '')}" maxlength="30">` : ''}
          ${s.types ? `<label>Jenis</label><select class="ty">${typeOpts(s.types, r[s.typeKey])}</select>` : ''}
          <p>
            <button type="button" class="save">Simpan</button>
            <button type="button" class="secondary tog">${r.isActive === false ? 'Aktifkan' : 'Nyahaktifkan'}</button>
            ${r.isActive === false ? '<span class="tag MAINTENANCE">Tidak aktif</span>' : ''}
          </p>
        </div>`).join('') || '<p class="muted">Tiada rekod.</p>'}
      <h2>Tambah baharu</h2>
      <form class="add">
        <label>${esc(s.label)}</label><input class="k" required maxlength="100">
        ${s.phone ? '<label>Telefon (pilihan)</label><input class="ph" maxlength="30">' : ''}
        ${s.types ? `<label>Jenis</label><select class="ty">${typeOpts(s.types)}</select>` : ''}
        <p><button type="submit">Tambah</button></p>
      </form>
      <div class="sm"></div>
    </div>`).join('')}
    <div class="card" id="pubcard">
      <h2>Laman awam</h2>
      <p class="muted">Senarai ikan di laman awam disalin automatik daripada Spesies ikan (yang aktif sahaja) setiap kali anda menyimpan.</p>
      <label for="pubphone">Nombor telefon syarikat (untuk butang Telefon dan WhatsApp)</label>
      <input id="pubphone" type="tel" maxlength="30" placeholder="contoh 012-3456789" value="${esc(pubPhone)}">
      <p><button type="button" id="pubsave">Simpan nombor</button>
         <button type="button" id="pubsync" class="secondary">Segerakkan senarai ikan sekarang</button></p>
      <div id="pubmsg"></div>
    </div>
    <div class="card">
      <h2>Muat data awal</h2>
      <p>Cipta kolam C01-C60 dan senarai contoh yang belum ada. Data sedia ada tidak ditimpa.</p>
      <button id="seed" class="secondary">Muat data awal</button>
      <div id="out" role="status"></div>
    </div>`;

  const validName = (s, section, id, value) => {
    const v = value.trim();
    if (v.length < 1) throw new Error('Nama tidak boleh kosong.');
    if (data[section.col].some((r) => r.id !== id && String(r[section.key]).trim().toLowerCase() === v.toLowerCase())) {
      throw new Error(`"${v}" sudah ada dalam senarai ini.`);
    }
    return v;
  };

  SECTIONS.forEach((s) => {
    const card = el.querySelector(`[data-col="${s.col}"]`);
    const msgBox = card.querySelector('.sm');
    const done = () => render(el);

    card.querySelectorAll('.itemrow').forEach((row) => {
      const id = row.dataset.id;
      const rec = data[s.col].find((r) => r.id === id);
      row.querySelector('.save').addEventListener('click', async () => {
        try {
          const patch = { [s.key]: validName(s, s, id, row.querySelector('.k').value) };
          if (s.phone) patch.phone = row.querySelector('.ph').value.trim();
          if (s.types) patch[s.typeKey] = row.querySelector('.ty').value;
          const b = writeBatch(db);
          b.update(doc(db, s.col, id), patch);
          audit(b, 'SETTING_UPDATE', id, { col: s.col, patch });
          await b.commit();
          if (s.col === 'fishSpecies') await syncPublic();
          done();
        } catch (e) { note(msgBox, e.message); }
      });
      row.querySelector('.tog').addEventListener('click', async () => {
        const nowActive = rec.isActive === false;
        if (!nowActive && !confirm('Nyahaktifkan? Ia tidak lagi muncul dalam pilihan baharu, tetapi rekod lama kekal.')) return;
        try {
          const b = writeBatch(db);
          b.update(doc(db, s.col, id), { isActive: nowActive });
          audit(b, nowActive ? 'SETTING_ACTIVATE' : 'SETTING_DEACTIVATE', id, { col: s.col });
          await b.commit();
          if (s.col === 'fishSpecies') await syncPublic();
          done();
        } catch (e) { note(msgBox, e.message); }
      });
    });

    card.querySelector('.add').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const f = ev.target;
      try {
        const rec = { [s.key]: validName(s, s, null, f.querySelector('.k').value), isActive: true, createdAt: serverTimestamp() };
        if (s.phone) rec.phone = f.querySelector('.ph').value.trim();
        if (s.types) rec[s.typeKey] = f.querySelector('.ty').value;
        if (s.col === 'vehicles') rec.status = 'AVAILABLE';
        const b = writeBatch(db);
        const ref = doc(collection(db, s.col));
        b.set(ref, rec);
        audit(b, 'SETTING_ADD', ref.id, { col: s.col, name: rec[s.key] });
        await b.commit();
        if (s.col === 'fishSpecies') await syncPublic();
        done();
      } catch (e) { note(msgBox, e.message); }
    });
  });

  const pm = el.querySelector('#pubmsg');
  el.querySelector('#pubsave').addEventListener('click', async () => {
    const v = el.querySelector('#pubphone').value.trim();
    if (v && !/^[\d\s+\-()]{7,20}$/.test(v)) return note(pm, 'Nombor telefon tidak sah.');
    try { await setDoc(doc(db, 'publicContent', 'home'), { phone: v, updatedAt: serverTimestamp() }, { merge: true }); note(pm, 'Nombor disimpan.', true); }
    catch (e) { note(pm, e.message); }
  });
  el.querySelector('#pubsync').addEventListener('click', async () => {
    try { const n = await syncPublic(); note(pm, `Siap. ${n} jenis ikan dipaparkan di laman awam.`, true); }
    catch (e) { note(pm, e.message); }
  });

  const out = el.querySelector('#out');
  el.querySelector('#seed').addEventListener('click', async (ev) => {
    if (!confirm('Muat data awal sekarang?')) return;
    ev.target.disabled = true;
    try {
      const n = await seed();
      await syncPublic();
      out.innerHTML = `<div class="msg ok">Siap. ${n} rekod baru dicipta.</div>`;
    } catch (e) {
      console.error(e);
      out.innerHTML = `<div class="msg err">Gagal: ${esc(e.message)}</div>`;
    } finally { ev.target.disabled = false; }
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
  for (let i = 0; i < ops.length; i += 400) {
    const b = writeBatch(db);
    ops.slice(i, i + 400).forEach(([ref, data]) => b.set(ref, data));
    await b.commit();
  }
  return ops.length;
}
