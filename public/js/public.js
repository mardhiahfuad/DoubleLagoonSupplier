// Laman awam: papar senarai ikan dan hantar pertanyaan. Hanya membaca `publicContent` dan menulis `enquiries`.
import { db } from '/admin/js/firebase.js';
import { doc, getDoc, addDoc, collection, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { buildEnquiry, waLink } from './enquiry.js';

// Gambar bagi setiap jenis ikan (kunci = nama dalam huruf kecil). illus = ilustrasi (dipaparkan penuh, tidak dipotong).
// Gambar mesti dalam folder public/img/ dan ialah gambar sendiri atau berlesen untuk digunakan.
const SPECIES_PHOTOS = {
  'siakap': { src: '/img/siakap.jpg' },
  'siakap putih': { src: '/img/siakap-putih.jpg', illus: true },
  'siakap merah': { src: '/img/siakap-merah.jpg', illus: true },
  'kerapu': { src: '/img/grouper-basket.jpg' },
  'kerapu bunga': { src: '/img/kerapu-hijau.jpg', illus: true },   // kerapu bunga = kerapu hijau (hijau berbintik)
  'kerapu hijau': { src: '/img/kerapu-hijau.jpg', illus: true },
  'kerapu hybrid': { src: '/img/kerapu-coklat.jpg', illus: true },  // coklat berbunga
};
const DEFAULT_SPECIES = ['Siakap', 'Siakap putih', 'Siakap merah', 'Kerapu', 'Kerapu hybrid', 'Kerapu bunga'];
const $ = (s) => document.querySelector(s);
const todayStr = () => new Date().toLocaleDateString('en-CA');

function paintSpecies(list) {
  const wrap = $('#species');
  wrap.textContent = '';
  list.forEach((n) => {
    const info = SPECIES_PHOTOS[n.trim().toLowerCase()];
    const card = document.createElement('figure');
    card.className = 's-fcard rv';
    const ph = document.createElement('div');
    ph.className = 'ph';
    if (info) {
      const img = document.createElement('img');
      img.src = info.src; img.alt = `Ikan ${n}`; img.loading = 'lazy';
      if (info.illus) img.className = 'illus';
      img.addEventListener('error', () => { ph.className = 'ph none'; ph.textContent = 'DLS'; });
      ph.appendChild(img);
    } else { ph.className = 'ph none'; ph.textContent = 'DLS'; }
    const cap = document.createElement('figcaption');
    const h = document.createElement('h3'); h.textContent = n;
    const p = document.createElement('p'); p.textContent = 'Saiz dan ketersediaan mengikut stok semasa.';
    const a = document.createElement('a'); a.href = '#hubungi'; a.textContent = 'Tanya harga';
    a.addEventListener('click', () => { const sel = $('#species-sel'); if (sel) sel.value = n; });
    cap.append(h, p, a);
    card.append(ph, cap);
    wrap.appendChild(card);
  });
  const sel = $('#species-sel');
  list.forEach((n) => { const o = document.createElement('option'); o.value = n; o.textContent = n; sel.appendChild(o); });
  observe();
}

function observe() {
  const els = document.querySelectorAll('.rv:not(.in)');
  if (!('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('in')); return; }
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .12 });
  els.forEach((e) => io.observe(e));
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
        p.className = 's-actions';
        const a = document.createElement('a');
        a.className = 's-btn ghost';
        a.href = `tel:${tel.replace(/[^\d+]/g, '')}`;
        a.textContent = `Telefon ${tel}`;
        p.appendChild(a);
        const wa = waLink(tel);
        if (wa) {
          const w = document.createElement('a');
          w.className = 's-btn'; w.href = wa; w.textContent = 'WhatsApp'; w.target = '_blank'; w.rel = 'noopener';
          p.appendChild(w);
          const hw = $('#hero-wa');
          if (hw) { hw.href = wa; hw.target = '_blank'; hw.rel = 'noopener'; hw.hidden = false; }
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
observe();
