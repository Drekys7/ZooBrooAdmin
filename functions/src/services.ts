import { getApps, initializeApp, type AppOptions } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import type { Services } from "./handlers";

/**
 * Admin SDK services; inside the emulators the SDK connects to them via the *_EMULATOR_HOST variables.
 * Deployed, the default bucket comes from the FIREBASE_CONFIG of the project.
 */
export function adminServices(options?: AppOptions): Services {
  const app = getApps()[0] ?? initializeApp(options);
  const emulatedStorage = process.env.FIREBASE_STORAGE_EMULATOR_HOST;
  return {
    db: getFirestore(app),
    auth: getAuth(app),
    bucket: () => getStorage(app).bucket(),
    storageApiBase: emulatedStorage ? `http://${emulatedStorage.replace(/^https?:\/\//, "")}` : "https://firebasestorage.googleapis.com",
  };
}
