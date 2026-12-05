import { db } from '../firebase.js';
import { collection, getDocs, query, where } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc } from '../app.js';
import { recordPayment } from '../deliveryops.js';
import { PAY_METHODS, PAY_STATUS_LABEL } from '../delivery.js';
import { parseRM, formatRM, formatKg } from '../money.js';
import { todayStr } from '../orders.js';
import { billSheetHtml } from '../billsheet.js';
import { BILL_HEADER } from '../billconfig.js';

const note = (box, text, ok = false) => {
  box.innerHTML = `<div class="msg ${ok ? 'ok' : 'err'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</div>`;
};

export async function render(el, selectedId = null, filter = 'OPEN') {
  const [iSnap, spSnap, szSnap] = await Promise.all([
    getDocs(collection(db, 'invoices')), getDocs(collection(db, 'fishSpecies')), getDocs(collection(db, 'sizeCategories')),
  ]);
  const toMap = (s) => Object.fromEntries(s.docs.map((d) => [d.id, d.data().name]));
  const species = toMap(spSnap);
  const sizes = toMap(szSnap);
  const all = iSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.createdMs - a.createdMs);
  const shown = all.filter((i) => filter === 'ALL' ? true : filter === 'OPEN' ? i.paymentStatus !== 'PAID' : i.paymentStatus === filter);
  const owing = all.reduce((n, i) => n + (i.finalSen - i.paidSen), 0);

  el.innerHTML = `
    <h1 class="noprint">Bil & Bayaran</h1>
    <div class="card noprint"><b>Jumlah belum dibayar: ${esc(formatRM(owing))}</b>
      <label for="fl">Papar</label>
      <select id="fl">
        <option value="OPEN"${filter === 'OPEN' ? ' selected' : ''}>Belum selesai (belum bayar dan separa)</option>
        <option value="ALL"${filter === 'ALL' ? ' selected' : ''}>Semua</option>
        <option value="PAID"${filter === 'PAID' ? ' selected' : ''}>Selesai</option>
      </select></div>
    <div id="panel"></div>
    <div class="card noprint"><h2>Senarai bil</h2>
      ${shown.length ? `<div class="list">${shown.map((i) => `
        <button type="button" class="row" data-id="${esc(i.id)}"${i.id === selectedId ? ' aria-pressed="true"' : ''}>
          <b>${esc(i.invoiceNumber)} | ${esc(i.customerName)} <span class="tag ${esc(i.paymentStatus)}">${esc(PAY_STATUS_LABEL[i.paymentStatus])}</span></b>
          <small>${esc(i.invoiceDate)} | Bil ${esc(formatRM(i.finalSen))} | Baki ${esc(formatRM(i.finalSen - i.paidSen))}</small>
        </button>`).join('')}</div>` : '<p class="muted">Tiada bil.</p>'}
    </div>`;
  el.querySelector('#fl').addEventListener('change', (ev) => render(el, null, ev.target.value));
  el.querySelectorAll('.row').forEach((b) => b.addEventListener('click', () => render(el, b.dataset.id, filter)));
  if (!selectedId) return;
  const inv = all.find((i) => i.id === selectedId);
  if (!inv) return;

  const pSnap = await getDocs(query(collection(db, 'payments'), where('invoiceId', '==', inv.id)));
  const pays = pSnap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.createdMs - b.createdMs);
  const outstanding = inv.finalSen - inv.paidSen;
  const panel = el.querySelector('#panel');
  panel.innerHTML = `<div class="card" id="invoice">
    <h2>Bil ${esc(inv.invoiceNumber)} <span class="tag ${esc(inv.paymentStatus)}">${esc(PAY_STATUS_LABEL[inv.paymentStatus])}</span></h2>
    <p>DOUBLE LAGOON SUPPLIERS, Kampung Gong Batu, Permaisuri, 22100 Setiu, Terengganu</p>
    <p><b>${esc(inv.customerName)}</b>${inv.destination ? ' | ' + esc(inv.destination) : ''}<br>Tarikh: ${esc(inv.invoiceDate)}</p>
    <ul>${inv.lines.map((l) => `<li><b>${esc(species[l.speciesId] ?? '?')}, ${esc(sizes[l.sizeId] ?? '?')}</b>
      (kolam ${esc(l.cageCode)})<br>
      Muatan ${esc(formatKg(l.loadingG))} - mati ${esc(formatKg(l.deadG))}${l.deadQty > 0 ? ` (${esc(l.deadQty)} ekor)` : ''}
      = <b>${esc(formatKg(l.billableG))}</b> x ${esc(formatRM(l.priceSenPerKg))}/kg<br>
      Kasar ${esc(formatRM(l.grossSen))} - potongan ${esc(formatRM(l.deductionSen))} = <b>${esc(formatRM(l.finalSen))}</b></li>`).join('')}</ul>
    <p>Jumlah kasar: ${esc(formatRM(inv.grossSen))}<br>Potongan ikan mati: ${esc(formatRM(inv.deductionSen))}<br>
      <b>Jumlah bil: ${esc(formatRM(inv.finalSen))}</b><br>Dibayar: ${esc(formatRM(inv.paidSen))}<br>
      <b>Baki: ${esc(formatRM(outstanding))}</b></p>
    <h2>Bayaran</h2>
    ${pays.length ? `<ul>${pays.map((p) => `<li>${esc(p.paymentDate)}: ${esc(formatRM(p.amountSen))} (${esc(PAY_METHODS[p.method] ?? p.method)})${p.reference ? ' | Rujukan ' + esc(p.reference) : ''}${p.remarks ? ' | ' + esc(p.remarks) : ''}</li>`).join('')}</ul>` : '<p class="muted">Belum ada bayaran.</p>'}
    <button type="button" id="print" class="secondary noprint">Cetak bil / simpan PDF</button>
    ${outstanding > 0 ? `<div class="noprint"><h2>Rekod bayaran</h2>
      <form id="pf">
        <label for="a">Jumlah (RM)</label><input id="a" inputmode="decimal" placeholder="contoh ${esc((outstanding / 100).toFixed(2))}" required>
        <p><button type="button" id="full" class="secondary">Bayar penuh baki</button></p>
        <label for="m">Kaedah</label><select id="m">${Object.entries(PAY_METHODS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select>
        <label for="d">Tarikh bayaran</label><input id="d" type="date" value="${esc(todayStr())}" required>
        <label for="r">Rujukan pindahan (pilihan)</label><input id="r" maxlength="100">
        <label for="n">Catatan (pilihan)</label><input id="n" maxlength="200">
        <p><button type="submit">Simpan bayaran</button></p>
      </form><div id="pm"></div></div>` : '<p class="msg ok">Bil ini telah dibayar sepenuhnya.</p>'}
  </div>
  ${billSheetHtml({ inv, pays, species, sizes, header: BILL_HEADER, esc })}`;
  panel.querySelector('#print').addEventListener('click', () => {
    document.body.classList.add('print-bill');
    window.addEventListener('afterprint', () => document.body.classList.remove('print-bill'), { once: true });
    window.print();
  });
  const f = panel.querySelector('#pf');
  if (f) {
    f.querySelector('#full').addEventListener('click', () => { f.a.value = (outstanding / 100).toFixed(2); });
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        const amountSen = parseRM(f.a.value);
        if (amountSen === null) throw new Error('Jumlah tidak sah. Guna format seperti 500.00.');
        await recordPayment({ invoiceId: inv.id, amountSen, method: f.m.value, date: f.d.value,
          reference: f.r.value, remarks: f.n.value });
        render(el, inv.id, filter);
      } catch (e) { note(panel.querySelector('#pm'), e.message); btn.disabled = false; }
    });
  }
  panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
