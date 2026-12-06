import { getApps, initializeApp, type AppOptions } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import type { Services } from "./handlers";

/** Admin SDK services; inside the emulators the SDK connects to them via the *_EMULATOR_HOST variables. */
export function adminServices(options?: AppOptions): Services {
  const app = getApps()[0] ?? initializeApp(options);
  return { db: getFirestore(app), auth: getAuth(app) };
}
