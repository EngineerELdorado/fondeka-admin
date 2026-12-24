// Only public Web App settings shared by the page and the compiled worker.
export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
};
export const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
export const configured = Boolean(vapidKey && Object.values(firebaseConfig).every(Boolean));
