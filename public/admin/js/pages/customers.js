import { db } from '../firebase.js';
import { collection, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc } from '../app.js';
import { CUSTOMER_TYPES, addCustomer, setCustomerActive, listPrices, setPrice } from '../customerops.js';
import { parseRM, formatRM } from '../money.js';
import { covers } from '../pricing.js';

const today = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD ikut waktu tempatan
let HIDDEN = new Set(); // id spesies/saiz yang dinyahaktifkan: tidak muncul dalam pilihan baharu
const opt = (map) => Object.entries(map).filter(([id]) => !HIDDEN.has(id)).map(([id, n]) => `<option value="${esc(id)}">${esc(n)}</option>`).join('');
const note = (box, text, ok = false) => {
  box.innerHTML = `<div class="msg ${ok ? 'ok' : 'err'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</div>`;
};

export async function render(el, selectedId = null) {
  const [cSnap, spSnap, szSnap] = await Promise.all([
    getDocs(collection(db, 'customers')),
    getDocs(collection(db, 'fishSpecies')),
    getDocs(collection(db, 'sizeCategories')),
  ]);
  const toMap = (s) => Object.fromEntries(s.docs.map((d) => [d.id, d.data().name]));
  const species = toMap(spSnap);
  const sizes = toMap(szSnap);
  HIDDEN = new Set([...spSnap.docs, ...szSnap.docs].filter((d) => d.data().isActive === false).map((d) => d.id));
  const customers = cSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => a.name.localeCompare(b.name));

  el.innerHTML = `
    <h1>Pelanggan</h1>
    <div class="card">
      <h2>Tambah pelanggan</h2>
      <form id="nc">
        <label for="n">Nama pelanggan / syarikat</label><input id="n" required maxlength="100">
        <label for="p">Telefon</label><input id="p" inputmode="tel" required maxlength="30">
        <label for="t">Jenis</label><select id="t" required><option value="">Pilih...</option>${opt(CUSTOMER_TYPES)}</select>
        <label for="a">Alamat (pilihan)</label><input id="a" maxlength="300">
        <p><button type="submit">Simpan pelanggan</button></p>
      </form><div id="nm"></div>
    </div>
    <div id="panel"></div>
    <div class="card"><h2>Senarai pelanggan (${customers.length})</h2>
      ${customers.length ? `<div class="list">${customers.map((c) => `
        <button type="button" class="row${c.isActive === false ? ' off' : ''}" data-id="${esc(c.id)}"${c.id === selectedId ? ' aria-pressed="true"' : ''}>
          <b>${esc(c.name)}</b>
          <small>${esc(CUSTOMER_TYPES[c.type] ?? c.type)} | ${esc(c.phone)}${c.isActive === false ? ' | DIARKIB' : ''}</small>
        </button>`).join('')}</div>` : '<p class="muted">Belum ada pelanggan.</p>'}
    </div>`;

  const f = el.querySelector('#nc');
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = f.querySelector('button'); btn.disabled = true;
    try {
      const id = await addCustomer({ name: f.n.value, phone: f.p.value, type: f.t.value, address: f.a.value });
      render(el, id);
    } catch (e) { note(el.querySelector('#nm'), e.message); btn.disabled = false; }
  });

  el.querySelectorAll('.row').forEach((b) => b.addEventListener('click', () => {
    render(el, b.dataset.id);
  }));

  if (selectedId) {
    const c = customers.find((x) => x.id === selectedId);
    if (c) await showCustomer(el.querySelector('#panel'), c, species, sizes, () => render(el, selectedId));
  }
}

async function showCustomer(panel, c, species, sizes, reload) {
  const prices = await listPrices(c.id);
  const now = today();
  const label = (p) => `${species[p.speciesId] ?? '?'}, ${sizes[p.sizeId] ?? '?'}`;
  const sorted = prices.filter((p) => p.isActive !== false).sort((a, b) =>
    label(a).localeCompare(label(b)) || b.effectiveFrom.localeCompare(a.effectiveFrom));

  panel.innerHTML = `<div class="card">
    <h2>${esc(c.name)}</h2>
    <p class="muted">${esc(CUSTOMER_TYPES[c.type] ?? c.type)} | ${esc(c.phone)}${c.address ? ' | ' + esc(c.address) : ''}</p>
    <h2>Senarai harga (RM sekilogram)</h2>
    ${sorted.length ? `<ul>${sorted.map((p) => `<li>${esc(label(p))}: <strong>${esc(formatRM(p.priceSen))}/kg</strong>
        <span class="muted">(${esc(p.effectiveFrom)} hingga ${esc(p.effectiveUntil ?? 'sekarang')})</span>
        ${covers(p, now) ? '<span class="tag OCCUPIED">Semasa</span>' : ''}</li>`).join('')}</ul>`
      : '<p class="muted">Belum ada harga. Tetapkan harga di bawah.</p>'}
    <h2>Tetapkan atau tukar harga</h2>
    <form id="pf">
      <label for="sp">Spesies</label><select id="sp" required><option value="">Pilih...</option>${opt(species)}</select>
      <label for="sz">Saiz</label><select id="sz" required><option value="">Pilih...</option>${opt(sizes)}</select>
      <label for="pr">Harga (RM/kg)</label><input id="pr" inputmode="decimal" placeholder="contoh 20.50" required>
      <label for="ef">Berkuat kuasa dari</label><input id="ef" type="date" value="${now}" required>
      <p class="muted">Harga lama kekal dalam sejarah dan bil lama tidak berubah.</p>
      <p><button type="submit">Simpan harga</button></p>
    </form>
    <div id="pm"></div>
    <p><button id="arc" class="secondary">${c.isActive === false ? 'Pulihkan pelanggan' : 'Arkibkan pelanggan'}</button></p>
  </div>`;

  const f = panel.querySelector('#pf');
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const btn = f.querySelector('button'); btn.disabled = true;
    const priceSen = parseRM(f.pr.value);
    try {
      if (priceSen === null) throw new Error('Harga tidak sah. Guna format seperti 20.50 (maksimum 2 tempat perpuluhan).');
      await setPrice({ customerId: c.id, speciesId: f.sp.value, sizeId: f.sz.value, priceSen, effectiveFrom: f.ef.value });
      reload();
    } catch (e) { note(panel.querySelector('#pm'), e.message); btn.disabled = false; }
  });
  panel.querySelector('#arc').addEventListener('click', async () => {
    const archiving = c.isActive !== false;
    if (!confirm(archiving ? `Arkibkan ${c.name}? Rekod lama kekal.` : `Pulihkan ${c.name}?`)) return;
    try { await setCustomerActive(c.id, !archiving); reload(); }
    catch (e) { note(panel.querySelector('#pm'), e.message); }
  });
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
