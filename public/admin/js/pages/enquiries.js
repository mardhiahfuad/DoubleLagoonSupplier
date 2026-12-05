import { db } from '../firebase.js';
import { collection, doc, getDocs, writeBatch, serverTimestamp }
  from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc, session } from '../app.js';
import { ENQUIRY_STATUS, waLink } from '../../../js/enquiry.js';

export async function render(el, filter = 'BARU') {
  const snap = await getDocs(collection(db, 'enquiries'));
  const all = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (b.createdAt?.toMillis?.() ?? Infinity) - (a.createdAt?.toMillis?.() ?? Infinity));
  const shown = all.filter((e) => filter === 'ALL' || (e.status ?? 'BARU') === filter);
  const newCount = all.filter((e) => (e.status ?? 'BARU') === 'BARU').length;

  el.innerHTML = `
    <h1>Pertanyaan</h1>
    <div class="card"><b>Pertanyaan baru: ${newCount}</b>
      <label for="fl">Papar</label>
      <select id="fl">
        <option value="BARU"${filter === 'BARU' ? ' selected' : ''}>Baru</option>
        <option value="DIHUBUNGI"${filter === 'DIHUBUNGI' ? ' selected' : ''}>Sudah dihubungi</option>
        <option value="SELESAI"${filter === 'SELESAI' ? ' selected' : ''}>Selesai</option>
        <option value="ALL"${filter === 'ALL' ? ' selected' : ''}>Semua</option>
      </select></div>
    ${shown.length ? shown.map((e) => {
      const wa = waLink(e.phone);
      const when = e.createdAt?.toDate ? e.createdAt.toDate().toLocaleString('ms-MY') : '';
      return `<div class="card" data-id="${esc(e.id)}">
        <h2>${esc(e.name)} <span class="tag ${esc(e.status ?? 'BARU')}">${esc(ENQUIRY_STATUS[e.status ?? 'BARU'] ?? e.status)}</span></h2>
        <p class="muted">${esc(when)}</p>
        <p><a href="tel:${esc(String(e.phone).replace(/[^\d+]/g, ''))}">${esc(e.phone)}</a>${wa ? ` | <a href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}</p>
        <ul>
          ${e.species ? `<li>Ikan: ${esc(e.species)}</li>` : ''}
          ${e.estimate ? `<li>Anggaran: ${esc(e.estimate)}</li>` : ''}
          ${e.deliveryDate ? `<li>Tarikh diperlukan: ${esc(e.deliveryDate)}</li>` : ''}
          ${e.destination ? `<li>Destinasi: ${esc(e.destination)}</li>` : ''}
          ${e.remarks ? `<li>Catatan: ${esc(e.remarks)}</li>` : ''}
        </ul>
        <p>
          ${(e.status ?? 'BARU') !== 'DIHUBUNGI' ? '<button type="button" data-s="DIHUBUNGI" class="secondary">Tanda sudah dihubungi</button>' : ''}
          ${(e.status ?? 'BARU') !== 'SELESAI' ? '<button type="button" data-s="SELESAI">Tanda selesai</button>' : ''}
        </p></div>`;
    }).join('') : '<div class="card"><p class="muted">Tiada pertanyaan.</p></div>'}`;

  el.querySelector('#fl').addEventListener('change', (ev) => render(el, ev.target.value));
  el.querySelectorAll('[data-s]').forEach((b) => b.addEventListener('click', async () => {
    const id = b.closest('[data-id]').dataset.id;
    b.disabled = true;
    try {
      const w = writeBatch(db);
      w.update(doc(db, 'enquiries', id), { status: b.dataset.s });
      w.set(doc(collection(db, 'auditLogs')), {
        action: 'ENQUIRY_STATUS', ref: id, details: { status: b.dataset.s },
        by: { uid: session.user.uid, name: session.profile.fullName || session.user.email }, at: serverTimestamp(),
      });
      await w.commit();
      render(el, filter);
    } catch (e) { console.error(e); alert('Gagal mengemas kini: ' + e.message); b.disabled = false; }
  }));
}
