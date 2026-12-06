export type FirebaseSettings = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  appId?: string;
  /** Connect to the local Firebase emulators (`npm run emulators`) instead of a real project. */
  useEmulators: boolean;
};

type Env = Record<string, string | boolean | undefined>;

const EMULATOR_PROJECT_ID = "demo-zoobros";

/** Reads the Firebase web configuration from Vite environment variables (see `.env.example`). */
export function readFirebaseSettings(env: Env): FirebaseSettings {
  const value = (name: string) => {
    const entry = env[name];
    return typeof entry === "string" && entry.trim() ? entry.trim() : undefined;
  };
  const useEmulators = value("VITE_FIREBASE_EMULATORS") === "true";
  const projectId = value("VITE_FIREBASE_PROJECT_ID") ?? (useEmulators ? EMULATOR_PROJECT_ID : undefined);
  const apiKey = value("VITE_FIREBASE_API_KEY") ?? (useEmulators ? "demo-api-key" : undefined);
  if (!projectId || !apiKey) {
    throw new Error("Firebase ist nicht konfiguriert: VITE_FIREBASE_PROJECT_ID und VITE_FIREBASE_API_KEY fehlen (siehe .env.example).");
  }
  return {
    apiKey,
    projectId,
    authDomain: value("VITE_FIREBASE_AUTH_DOMAIN") ?? `${projectId}.firebaseapp.com`,
    storageBucket: value("VITE_FIREBASE_STORAGE_BUCKET") ?? (useEmulators ? `${projectId}.appspot.com` : `${projectId}.firebasestorage.app`),
    appId: value("VITE_FIREBASE_APP_ID"),
    useEmulators,
  };
}
