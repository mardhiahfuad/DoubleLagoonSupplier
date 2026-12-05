import { db } from '../firebase.js';
import { collection, getDocs } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { esc } from '../app.js';
import { addSupplier, createPurchase, paySupplier, addExpense, addWorkerPayment, markWorkerPaid } from '../costops.js';
import { UNITS, COST_METHODS, WORKER_PAY_LABEL, parseQty, formatQty, countTrips, sumInPeriod } from '../costs.js';
import { PAY_STATUS_LABEL } from '../delivery.js';
import { parseRM, formatRM } from '../money.js';
import { todayStr } from '../orders.js';

const note = (box, text, ok = false) => {
  box.innerHTML = `<div class="msg ${ok ? 'ok' : 'err'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</div>`;
};
const opts = (rows, label, sel = '') => rows.map((r) =>
  `<option value="${esc(r.id)}"${r.id === sel ? ' selected' : ''}>${esc(label(r))}</option>`).join('');
const load = async (c) => (await getDocs(collection(db, c))).docs.map((d) => ({ id: d.id, ...d.data() }));
const active = (rows) => rows.filter((r) => r.isActive !== false);
const TABS = { pembelian: 'Pembelian', belanja: 'Perbelanjaan', gaji: 'Gaji pekerja', pembekal: 'Pembekal' };

export async function render(el, tab = 'pembelian') {
  const [purchases, expenses, wpays, suppliers, cats, workers, deliveries] = await Promise.all(
    ['purchases', 'expenses', 'workerPayments', 'suppliers', 'expenseCategories', 'workers', 'deliveries'].map(load));
  const byNew = (a, b) => (b.createdMs ?? 0) - (a.createdMs ?? 0);
  const today = todayStr();
  const m1 = today.slice(0, 7) + '-01', m2 = today.slice(0, 7) + '-31';
  const sumP = sumInPeriod(purchases, 'date', 'totalSen', m1, m2);
  const sumE = sumInPeriod(expenses, 'date', 'amountSen', m1, m2);
  const sumW = wpays.filter((w) => w.month === today.slice(0, 7)).reduce((n, w) => n + w.totalSen, 0);
  const owingSup = purchases.reduce((n, p) => n + (p.totalSen - p.paidSen), 0);

  el.innerHTML = `
    <h1>Pembelian & Perbelanjaan</h1>
    <div class="card"><b>Bulan ini (rekod yang dimasukkan sahaja)</b>
      <p>Pembelian: ${esc(formatRM(sumP))} | Perbelanjaan: ${esc(formatRM(sumE))} | Gaji pekerja: ${esc(formatRM(sumW))}</p>
      <p>Hutang kepada pembekal: <b>${esc(formatRM(owingSup))}</b></p>
      <p class="muted">Pembelian dan perbelanjaan dicatat berasingan. Trip yang dikaitkan dengan penghantaran dikira sekali sahaja sebagai perbelanjaan.</p></div>
    <label for="tab">Bahagian</label>
    <select id="tab">${Object.entries(TABS).map(([k, v]) => `<option value="${k}"${k === tab ? ' selected' : ''}>${v}</option>`).join('')}</select>
    <div id="body"></div>`;
  el.querySelector('#tab').addEventListener('change', (e) => render(el, e.target.value));
  const body = el.querySelector('#body');
  const again = () => render(el, tab);

  if (tab === 'pembelian') {
    body.innerHTML = `
      <form id="pf" class="card"><h2>Rekod pembelian</h2>
        <label for="psup">Pembekal (pilihan)</label>
        <select id="psup"><option value="">Tidak diketahui</option>${opts(active(suppliers), (s) => s.name)}</select>
        <label for="pdate">Tarikh</label><input id="pdate" type="date" value="${today}" required>
        <div id="plines"></div>
        <p><button type="button" id="addline" class="secondary">+ Tambah barang</button></p>
        <label for="ppaid">Dibayar sekarang (RM, 0 jika hutang)</label>
        <input id="ppaid" inputmode="decimal" value="0">
        <label for="prem">Catatan</label><input id="prem" maxlength="300">
        <p><b id="ptotal">Jumlah: RM0.00</b></p>
        <p><button type="submit">Simpan pembelian</button></p><div id="pmsg"></div></form>
      <div class="card"><h2>Senarai pembelian</h2>
        ${purchases.sort(byNew).slice(0, 40).map((p) => `
          <div class="card"><b>${esc(p.date)} | ${esc(p.supplierName || 'Tiada pembekal')}
            <span class="tag ${esc(p.paymentStatus)}">${esc(PAY_STATUS_LABEL[p.paymentStatus])}</span></b>
            <p>Jumlah ${esc(formatRM(p.totalSen))} | Dibayar ${esc(formatRM(p.paidSen))} | Baki ${esc(formatRM(p.totalSen - p.paidSen))}</p>
            ${p.paymentStatus !== 'PAID' ? `<div data-pay="${esc(p.id)}">
              <label>Bayar pembekal (RM)</label><input class="amt" inputmode="decimal">
              <p><button type="button" class="paybtn">Rekod bayaran</button></p><div class="pm"></div></div>` : ''}
          </div>`).join('') || '<p class="muted">Tiada pembelian.</p>'}</div>`;
    const lines = body.querySelector('#plines');
    const addLine = () => {
      const d = document.createElement('div'); d.className = 'card line';
      d.innerHTML = `<label>Barang</label><input class="li" maxlength="100" placeholder="contoh Pelet, Ikan baja">
        <label>Kuantiti</label><input class="lq" inputmode="decimal">
        <label>Unit</label><select class="lu">${Object.entries(UNITS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <label>Harga seunit (RM)</label><input class="lp" inputmode="decimal">`;
      lines.appendChild(d);
    };
    addLine();
    body.querySelector('#addline').addEventListener('click', addLine);
    const readLines = () => [...lines.querySelectorAll('.line')].map((d) => ({
      item: d.querySelector('.li').value, qtyMilli: parseQty(d.querySelector('.lq').value),
      unit: d.querySelector('.lu').value, unitSen: parseRM(d.querySelector('.lp').value),
    }));
    const upd = () => {
      let t = 0;
      readLines().forEach((l) => { if (l.qtyMilli && l.unitSen) t += Math.floor((l.qtyMilli * l.unitSen + 500) / 1000); });
      body.querySelector('#ptotal').textContent = `Jumlah: ${formatRM(t)}`;
    };
    lines.addEventListener('input', upd);
    body.querySelector('#pf').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const box = body.querySelector('#pmsg'); const btn = ev.submitter; btn.disabled = true;
      try {
        const sup = body.querySelector('#psup');
        const ls = readLines();
        ls.forEach((l, i) => { if (l.qtyMilli === null) throw new Error(`Barang ${i + 1}: kuantiti tidak sah.`);
          if (l.unitSen === null) throw new Error(`Barang ${i + 1}: harga tidak sah.`); });
        const paid = parseRM(body.querySelector('#ppaid').value);
        if (paid === null) throw new Error('Jumlah dibayar tidak sah.');
        await createPurchase({ supplierId: sup.value, supplierName: sup.value ? sup.selectedOptions[0].textContent : '',
          date: body.querySelector('#pdate').value, lines: ls, paidSen: paid, remarks: body.querySelector('#prem').value });
        again();
      } catch (e) { note(box, e.message); btn.disabled = false; }
    });
    body.querySelectorAll('[data-pay]').forEach((w) => w.querySelector('.paybtn').addEventListener('click', async (ev) => {
      ev.target.disabled = true;
      try {
        const amt = parseRM(w.querySelector('.amt').value);
        if (amt === null) throw new Error('Jumlah tidak sah.');
        await paySupplier({ purchaseId: w.dataset.pay, amountSen: amt, date: today });
        again();
      } catch (e) { note(w.querySelector('.pm'), e.message); ev.target.disabled = false; }
    }));
  }

  if (tab === 'belanja') {
    const recent = deliveries.sort(byNew).slice(0, 30);
    body.innerHTML = `
      <form id="ef" class="card"><h2>Rekod perbelanjaan</h2>
        <label for="ecat">Kategori</label><select id="ecat"><option value="">Pilih...</option>${opts(active(cats), (c) => c.name)}</select>
        <label for="edate">Tarikh</label><input id="edate" type="date" value="${today}" required>
        <label for="edesc">Keterangan</label><input id="edesc" maxlength="200" placeholder="contoh Minyak Hilux ke Kuala Terengganu">
        <label for="eamt">Jumlah (RM)</label><input id="eamt" inputmode="decimal">
        <label for="emeth">Cara bayaran</label><select id="emeth">${Object.entries(COST_METHODS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
        <label for="edel">Kaitkan dengan penghantaran (pilihan)</label>
        <select id="edel"><option value="">Tiada</option>${opts(recent, (d) => `${d.deliveryDate} | ${d.customerName} | ${d.vehicleLabel}`)}</select>
        <p><button type="submit">Simpan perbelanjaan</button></p><div id="emsg"></div></form>
      <div class="card"><h2>Senarai perbelanjaan</h2>
        ${expenses.sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 50).map((x) => `
          <div class="row"><b>${esc(x.date)} | ${esc(x.categoryName)} | ${esc(formatRM(x.amountSen))}</b>
            <small>${esc(x.description)}${x.deliveryLabel ? ' | Trip: ' + esc(x.deliveryLabel) : ''} | ${esc(COST_METHODS[x.method] ?? '')}</small></div>`).join('') || '<p class="muted">Tiada perbelanjaan.</p>'}</div>`;
    body.querySelector('#ef').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const box = body.querySelector('#emsg'); const btn = ev.submitter; btn.disabled = true;
      try {
        const cs = body.querySelector('#ecat'); const ds = body.querySelector('#edel');
        const amt = parseRM(body.querySelector('#eamt').value);
        if (amt === null) throw new Error('Jumlah tidak sah.');
        await addExpense({ categoryId: cs.value, categoryName: cs.value ? cs.selectedOptions[0].textContent : '',
          date: body.querySelector('#edate').value, description: body.querySelector('#edesc').value, amountSen: amt,
          method: body.querySelector('#emeth').value, deliveryId: ds.value, deliveryLabel: ds.value ? ds.selectedOptions[0].textContent : '' });
        again();
      } catch (e) { note(box, e.message); btn.disabled = false; }
    });
  }

  if (tab === 'gaji') {
    body.innerHTML = `
      <form id="wf" class="card"><h2>Gaji pekerja (ikut trip)</h2>
        <label for="wwk">Pekerja</label><select id="wwk"><option value="">Pilih...</option>${opts(active(workers), (w) => w.name)}</select>
        <label for="wmon">Bulan</label><input id="wmon" type="month" value="${today.slice(0, 7)}">
        <label for="wtrip">Bilangan trip</label><input id="wtrip" inputmode="numeric">
        <p class="muted" id="whint"></p>
        <label for="wrate">Kadar setiap trip (RM)</label><input id="wrate" inputmode="decimal">
        <label for="wst">Status</label><select id="wst"><option value="UNPAID">Belum dibayar</option><option value="PAID">Sudah dibayar</option></select>
        <p><b id="wtot">Jumlah: RM0.00</b></p>
        <p><button type="submit">Simpan</button></p><div id="wmsg"></div></form>
      <div class="card"><h2>Rekod gaji</h2>
        ${wpays.sort((a, b) => String(b.month).localeCompare(String(a.month))).slice(0, 50).map((w) => `
          <div class="row" data-id="${esc(w.id)}"><b>${esc(w.month)} | ${esc(w.workerName)} | ${esc(formatRM(w.totalSen))} <span class="tag ${w.status === 'PAID' ? 'PAID' : 'UNPAID'}">${esc(WORKER_PAY_LABEL[w.status])}</span></b>
            <small>${w.tripCount} trip x ${esc(formatRM(w.rateSen))}${w.paymentDate ? ' | Dibayar ' + esc(w.paymentDate) : ''}</small>
            ${w.status !== 'PAID' ? '<button type="button" class="paid">Tanda sudah dibayar</button>' : ''}</div>`).join('') || '<p class="muted">Tiada rekod.</p>'}</div>`;
    const f = body.querySelector('#wf');
    const hint = () => {
      const w = f.querySelector('#wwk').value; const m = f.querySelector('#wmon').value;
      if (!w || !m) return;
      const n = countTrips(deliveries, w, m);
      f.querySelector('#whint').textContent = `Penghantaran direkod untuk pemandu ini bulan itu: ${n} trip. Boleh diubah jika perlu.`;
      f.querySelector('#wtrip').value = n || '';
      tot();
    };
    const tot = () => {
      const t = Number(f.querySelector('#wtrip').value); const r = parseRM(f.querySelector('#wrate').value);
      f.querySelector('#wtot').textContent = `Jumlah: ${Number.isInteger(t) && t > 0 && r ? formatRM(t * r) : 'RM0.00'}`;
    };
    f.querySelector('#wwk').addEventListener('change', hint);
    f.querySelector('#wmon').addEventListener('change', hint);
    f.querySelector('#wtrip').addEventListener('input', tot);
    f.querySelector('#wrate').addEventListener('input', tot);
    f.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const box = f.querySelector('#wmsg'); const btn = ev.submitter; btn.disabled = true;
      try {
        const ws = f.querySelector('#wwk'); const trips = f.querySelector('#wtrip').value.trim();
        if (!/^\d+$/.test(trips)) throw new Error('Bilangan trip mesti nombor bulat.');
        const rate = parseRM(f.querySelector('#wrate').value);
        if (rate === null) throw new Error('Kadar tidak sah.');
        const st = f.querySelector('#wst').value;
        await addWorkerPayment({ workerId: ws.value, workerName: ws.value ? ws.selectedOptions[0].textContent : '',
          month: f.querySelector('#wmon').value, tripCount: Number(trips), rateSen: rate, status: st, paymentDate: today });
        again();
      } catch (e) { note(box, e.message); btn.disabled = false; }
    });
    body.querySelectorAll('.paid').forEach((b) => b.addEventListener('click', async () => {
      if (!confirm('Tanda gaji ini sebagai sudah dibayar?')) return;
      b.disabled = true;
      try { await markWorkerPaid({ id: b.closest('[data-id]').dataset.id, date: today }); again(); }
      catch (e) { alert(e.message); b.disabled = false; }
    }));
  }

  if (tab === 'pembekal') {
    body.innerHTML = `
      <form id="sf" class="card"><h2>Tambah pembekal</h2>
        <label for="sn">Nama</label><input id="sn" maxlength="100" required>
        <label for="sp">Telefon</label><input id="sp" type="tel" maxlength="30">
        <label for="sa">Alamat</label><input id="sa" maxlength="300">
        <p><button type="submit">Simpan pembekal</button></p><div id="smsg"></div></form>
      <div class="card"><h2>Senarai pembekal</h2>
        ${suppliers.sort((a, b) => String(a.name).localeCompare(String(b.name))).map((s) => {
          const owe = purchases.filter((p) => p.supplierId === s.id).reduce((n, p) => n + p.totalSen - p.paidSen, 0);
          return `<div class="row"><b>${esc(s.name)}</b><small>${esc(s.phone || '')} ${esc(s.address || '')} | Hutang: ${esc(formatRM(owe))}</small></div>`;
        }).join('') || '<p class="muted">Tiada pembekal.</p>'}</div>`;
    body.querySelector('#sf').addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const btn = ev.submitter; btn.disabled = true;
      try { await addSupplier({ name: body.querySelector('#sn').value, phone: body.querySelector('#sp').value, address: body.querySelector('#sa').value }); again(); }
      catch (e) { note(body.querySelector('#smsg'), e.message); btn.disabled = false; }
    });
  }
}
