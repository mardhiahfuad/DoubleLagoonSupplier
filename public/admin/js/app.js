import { auth, db, configured } from './firebase.js';
import { signInWithEmailAndPassword, signOut, onAuthStateChanged, sendPasswordResetEmail }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { doc, getDoc } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

const root = document.getElementById('app');
export const session = { user: null, profile: null };

// Halaman: tambah di sini apabila siap. Setiap modul eksport render(el).
const PAGES = [
  { id: 'papan', label: 'Papan Pemuka', load: () => import('./pages/dashboard.js') },
  { id: 'kolam', label: 'Kolam & Stok', load: () => import('./pages/cages.js') },
  { id: 'gred', label: 'Gred', load: () => import('./pages/grading.js') },
  { id: 'pelanggan', label: 'Pelanggan', load: () => import('./pages/customers.js') },
  { id: 'pesanan', label: 'Pesanan', load: () => import('./pages/orders.js') },
  { id: 'tuaian', label: 'Tuaian', load: () => import('./pages/harvest.js') },
  { id: 'penghantaran', label: 'Penghantaran', load: () => import('./pages/deliveries.js') },
  { id: 'bil', label: 'Bil & Bayaran', load: () => import('./pages/invoices.js') },
  { id: 'pertanyaan', label: 'Pertanyaan', load: () => import('./pages/enquiries.js') },
  { id: 'belanja', label: 'Belanja', load: () => import('./pages/costs.js') },
  { id: 'tetapan', label: 'Tetapan', load: () => import('./pages/settings.js'), adminOnly: true },
  { id: 'laporan', label: 'Laporan', load: () => import('./pages/reports.js') },
];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function showLogin(message = '') {
  root.innerHTML = `
    <main class="login card">
      <h1>DOUBLE LAGOON SUPPLIERS</h1>
      <p class="muted">Log masuk untuk urus ladang dan jualan.</p>
      ${configured ? '' : '<div class="msg err">Konfigurasi Firebase belum diisi (public/admin/js/firebase.js).</div>'}
      ${message ? `<div class="msg err">${esc(message)}</div>` : ''}
      <form id="f">
        <label for="e">E-mel</label>
        <input id="e" type="email" autocomplete="username" required>
        <label for="p">Kata laluan</label>
        <input id="p" type="password" autocomplete="current-password" required>
        <p><button type="submit" style="width:100%">Log masuk</button></p>
        <p><button type="button" id="reset" class="secondary" style="width:100%">Lupa kata laluan</button></p>
      </form>
    </main>`;
  const f = document.getElementById('f');
  f.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    try {
      await signInWithEmailAndPassword(auth, f.e.value.trim(), f.p.value);
    } catch {
      showLogin('E-mel atau kata laluan salah.');
    }
  });
  document.getElementById('reset').addEventListener('click', async () => {
    const email = f.e.value.trim();
    if (!email) return alert('Masukkan e-mel dahulu.');
    try { await sendPasswordResetEmail(auth, email); } catch { /* sengaja tidak dedahkan */ }
    alert('Jika e-mel itu berdaftar, pautan tetapan semula kata laluan telah dihantar.');
  });
}

function shell() {
  const pages = PAGES.filter((p) => !p.adminOnly || session.profile.role === 'ADMIN');
  root.innerHTML = `
    <header class="top">
      <strong>DOUBLE LAGOON SUPPLIERS</strong>
      <span>${esc(session.profile.fullName || session.user.email)}
        <button id="out" class="secondary" style="margin-left:.5rem;min-height:40px">Keluar</button></span>
    </header>
    <nav class="menu" aria-label="Menu utama">
      ${pages.map((p) => `<a href="#/${p.id}" data-id="${p.id}">${esc(p.label)}</a>`).join('')}
    </nav>
    <main id="view"></main>`;
  document.getElementById('out').addEventListener('click', () => signOut(auth));
  window.onhashchange = route;
  route();
}

async function route() {
  const id = location.hash.replace('#/', '') || PAGES[0].id;
  const page = PAGES.find((p) => p.id === id && (!p.adminOnly || session.profile.role === 'ADMIN')) || PAGES[0];
  document.querySelectorAll('nav.menu a').forEach((a) => {
    if (a.dataset.id === page.id) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  const view = document.getElementById('view');
  view.innerHTML = '<p class="muted">Memuatkan...</p>';
  try {
    const mod = await page.load();
    await mod.render(view);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="msg err">Ralat memuatkan halaman: ${esc(e.message)}</div>`;
  }
}

onAuthStateChanged(auth, async (user) => {
  if (!user) { session.user = null; session.profile = null; return showLogin(); }
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (!snap.exists() || snap.data().isActive !== true) {
      await signOut(auth);
      return showLogin('Akaun ini belum diberi akses. Sila hubungi pemilik.');
    }
    session.user = user;
    session.profile = snap.data();
    shell();
  } catch (e) {
    console.error(e);
    await signOut(auth);
    showLogin('Tidak dapat mengesahkan akaun. Cuba lagi.');
  }
});
