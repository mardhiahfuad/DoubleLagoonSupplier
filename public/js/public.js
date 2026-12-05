// Laman awam: papar senarai ikan dan hantar pertanyaan. Hanya membaca `publicContent` dan menulis `enquiries`.
import { db } from '/admin/js/firebase.js';
import { doc, getDoc, addDoc, collection, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { buildEnquiry, waLink } from './enquiry.js';

// Gambar bagi setiap jenis ikan (kunci = nama dalam huruf kecil). Tambah atau tukar gambar di sini.
// Gambar mesti dalam folder public/img/ dan ialah gambar sendiri atau berlesen untuk digunakan.
const SPECIES_PHOTOS = {
  'siakap': '/img/siakap.jpg',
  'siakap putih': '/img/siakap.jpg',
  'kerapu': '/img/grouper-basket.jpg',
  'kerapu bunga': '/img/grouper-deck.jpg',
};
const DEFAULT_SPECIES = ['Siakap', 'Siakap putih', 'Siakap merah', 'Kerapu', 'Kerapu hybrid', 'Kerapu bunga'];
const $ = (s) => document.querySelector(s);
const todayStr = () => new Date().toLocaleDateString('en-CA');

function paintSpecies(list) {
  const wrap = $('#species');
  wrap.textContent = '';
  // Gambar yang sama tidak diulang; kad bergambar dipaparkan dahulu, kad tanpa gambar kemudian.
  const used = new Set();
  const items = list.map((n) => {
    const p = SPECIES_PHOTOS[n.trim().toLowerCase()];
    const photo = p && !used.has(p) ? p : null;
    if (photo) used.add(photo);
    return { n, photo };
  }).sort((a, b) => Number(!!b.photo) - Number(!!a.photo));
  items.forEach(({ n, photo }) => {
    const card = document.createElement('figure');
    card.className = 'species-card';
    if (photo) {
      const img = document.createElement('img');
      img.src = photo; img.alt = `Ikan ${n}`; img.loading = 'lazy';
      img.addEventListener('error', () => img.remove()); // jika gambar gagal, kad kekal dengan nama
      card.appendChild(img);
    }
    const cap = document.createElement('figcaption');
    cap.textContent = n;
    card.appendChild(cap);
    wrap.appendChild(card);
  });
  const sel = $('#species-sel');
  list.forEach((n) => { const o = document.createElement('option'); o.value = n; o.textContent = n; sel.appendChild(o); });
}

async function loadContent() {
  let species = DEFAULT_SPECIES;
  try {
    const snap = await getDoc(doc(db, 'publicContent', 'home'));
    if (snap.exists()) {
      const c = snap.data();
      if (Array.isArray(c.species) && c.species.length) species = c.species.map(String).slice(0, 30);
      if (typeof c.phone === 'string' && c.phone.trim()) {
        const box = $('#contact-extra');
        const tel = c.phone.trim();
        const p = document.createElement('p');
        const a = document.createElement('a');
        a.href = `tel:${tel.replace(/[^\d+]/g, '')}`;
        a.textContent = `Telefon: ${tel}`;
        p.appendChild(a);
        const wa = waLink(tel);
        if (wa) {
          p.appendChild(document.createTextNode(' | '));
          const w = document.createElement('a');
          w.href = wa; w.textContent = 'WhatsApp'; w.rel = 'noopener';
          p.appendChild(w);
        }
        box.appendChild(p);
      }
    }
  } catch (e) { console.warn('Kandungan awam tidak dapat dimuatkan, guna senarai asal.', e); }
  paintSpecies(species);
}

function show(text, ok) {
  const box = $('#enq-msg');
  box.className = `msg ${ok ? 'ok' : 'err'}`;
  box.textContent = text;
}

$('#enq').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const f = ev.target;
  const btn = $('#send');
  if ($('#website').value) { show('Terima kasih. Pertanyaan anda telah dihantar.', true); return; } // perangkap bot
  try {
    const last = Number(localStorage.getItem('dl_enq_last') || 0);
    if (Date.now() - last < 60000) throw new Error('Sila tunggu seminit sebelum menghantar semula.');
  } catch (e) { if (e.message.startsWith('Sila')) { show(e.message, false); return; } }
  btn.disabled = true;
  try {
    const data = buildEnquiry({
      name: $('#name').value, phone: $('#phone').value, species: $('#species-sel').value, estimate: $('#estimate').value,
      deliveryDate: $('#deliveryDate').value, destination: $('#destination').value, remarks: $('#remarks').value,
    }, todayStr());
    await addDoc(collection(db, 'enquiries'), { ...data, createdAt: serverTimestamp() });
    try { localStorage.setItem('dl_enq_last', String(Date.now())); } catch { /* abaikan */ }
    f.reset();
    show('Terima kasih. Pertanyaan anda telah dihantar dan kami akan menghubungi anda.', true);
  } catch (e) {
    console.error(e);
    const known = /telefon|nama|tarikh|catatan|panjang|anggaran|spesies|destinasi/i.test(e.message);
    show(known ? e.message : 'Maaf, pertanyaan tidak dapat dihantar. Sila cuba lagi sebentar lagi.', false);
  } finally { btn.disabled = false; }
});

loadContent();
