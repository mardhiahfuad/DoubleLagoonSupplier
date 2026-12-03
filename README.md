# DOUBLE LAGOON SUPPLIERS

Sistem pengurusan ladang ikan dan bekalan. Plain HTML/JS + Firebase (Auth, Firestore, Hosting). Tiada Cloud Functions (pelan percuma).

## Status (Peringkat 1)
Siap dan diuji (9 ujian lulus): formula bil (`public/admin/js/money.js`), peraturan Firestore, log masuk, grid 60 kolam, data awal.
BELUM diuji terhadap Firebase sebenar: log masuk, seed, peraturan keselamatan (perlu projek Firebase anda).
Belum dibina: batch/stok, tuaian, pelanggan, pesanan, penghantaran, bil, bayaran, pembelian, laporan, laman awam.

## Cara jalankan
1. `npm i -g firebase-tools` lalu `firebase login`
2. Dalam folder ini: `firebase init` > pilih **Hosting** dan **Firestore** (guna fail sedia ada: public directory `public`, JANGAN timpa `firestore.rules` dan `firebase.json`).
3. Tampal config web app ke `public/admin/js/firebase.js`.
4. Firebase Console > Authentication > Users > tambah akaun ayah dan abang. Salin UID setiap akaun.
5. Firestore > Start collection `users` > Document ID = UID akaun ayah, medan:
   `fullName` (string), `email` (string), `role` = `ADMIN`, `isActive` = true (boolean).
   Untuk abang: sama, `role` = `MANAGEMENT`.
   (Langkah ini manual kerana tiada pengguna admin lagi untuk menulis dokumen pertama.)
6. `firebase deploy`
7. Buka `https://<projek>.web.app/admin/`, log masuk sebagai ayah, pergi Tetapan > Muat data awal.

## Ujian
`npm test`

afifahnaim1222 = CICdwDlcahXSJKsGH6ua9UiJMpm1
mardhiahfuad05 = G12P9NemPAQC8aTsHNZR3WqdoWv1
