// Pahibalo+ — Firebase setup
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyB9EVqgvJuhR3_xY9W53jhxBKQYIQ86mZE",
  authDomain: "pc316-pahibalo-3rdyear.firebaseapp.com",
  projectId: "pc316-pahibalo-3rdyear",
  storageBucket: "pc316-pahibalo-3rdyear.firebasestorage.app",
  messagingSenderId: "265630734763",
  appId: "1:265630734763:web:0295b7b8c18327e5605aee"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Only emails ending in one of these domains can sign up or log in.
export const ALLOWED_EMAIL_DOMAINS = ["ctu.edu.ph", "gmail.com"];

// Extra individual emails that are allowed, such as the main admin's Gmail.
export const EXTRA_ALLOWED_EMAILS = ["pahibaloplus@gmail.com", "alexaanderroel@gmail.com"];

export function isSchoolEmail(email) {
  const e = String(email).trim().toLowerCase();
  if (EXTRA_ALLOWED_EMAILS.includes(e)) return true;
  const domain = e.split("@")[1] || "";
  return ALLOWED_EMAIL_DOMAINS.some(d => domain === d || domain.endsWith("." + d));
}
