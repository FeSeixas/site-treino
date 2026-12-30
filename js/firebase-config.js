export const FIREBASE_SDK_VERSION = "11.1.0";

export const firebaseConfig = {
  apiKey: "AIzaSyAP_dTSFa6K61YIpSFvAKRpya9Z2NEA6KA",
  authDomain: "site-treino-cdb98.firebaseapp.com",
  projectId: "site-treino-cdb98",
  storageBucket: "site-treino-cdb98.firebasestorage.app",
  messagingSenderId: "1083595882123",
  appId: "1:1083595882123:web:ca71b1df709deff706de8e"
};

export function isFirebaseConfigured() {
  return Boolean(
    firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.includes("COLE_") &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId
  );
}
