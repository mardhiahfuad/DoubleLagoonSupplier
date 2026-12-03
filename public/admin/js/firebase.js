// Tampal konfigurasi Firebase web app anda di sini
// (Project settings > Your apps > Web app > SDK setup > Config).
// Konfigurasi ini boleh didedahkan; akses dikawal oleh firestore.rules.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js';
import { getFirestore } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

export const firebaseConfig = {
  apiKey: 'AIzaSyCNrbxaCJkoVesHx4uoQcUCT27uU1esZGw',
  authDomain: 'double-lagoon-suppliers.firebaseapp.com',
  projectId: 'double-lagoon-suppliers',
  storageBucket: 'double-lagoon-suppliers.firebasestorage.app.appspot.com',
  messagingSenderId: '261867134981',
  appId: '1:261867134981:web:9075cab838cff62a81bc6c',
};

export const configured = !firebaseConfig.apiKey.startsWith('GANTI');
const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
