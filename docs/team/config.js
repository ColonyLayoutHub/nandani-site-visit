// ====================================================================
//  Nandani Team App — settings.  Fill these ONCE (see firebase/SETUP.md)
// ====================================================================
export const CONFIG = {
  // Firebase console → Project settings → Your apps → Web app → "firebaseConfig"
  firebase: {
    apiKey: "PASTE_FIREBASE_API_KEY",
    authDomain: "PASTE_PROJECT_ID.firebaseapp.com",
    projectId: "PASTE_PROJECT_ID",
    storageBucket: "PASTE_PROJECT_ID.firebasestorage.app",
    messagingSenderId: "PASTE_SENDER_ID",
    appId: "PASTE_APP_ID"
  },
  // Google Cloud → APIs & Services → Credentials → API key
  // (enable "Maps JavaScript API" + "Routes API"; restrict key to your site)
  mapsKey: "PASTE_GOOGLE_MAPS_KEY",

  // Login ID "emp001" becomes emp001@<loginDomain> inside Firebase (no email is ever sent)
  loginDomain: "nandani-staff.com",
  defaultTaRate: 3,           // ₹ per km, if employee has none
  company: "NANDANI ASSOCIATES",
  clients: ["InCred / Cred","SRG / Sitara","Namdev Finvest","Ambit Finvest","Satin Housing Finance","Choice Finserv","Laxmi India Finance","Vastu Housing Finance","Ummeed Housing Finance","Muthoot FinCorp","Ugro Capital","Other"]
};
