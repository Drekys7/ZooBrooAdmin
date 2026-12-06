import { FirebaseError } from "firebase/app";

export { documentId } from "./draft-document";

/** Firestore stores no `undefined`; a JSON round trip drops it exactly like the schemas expect. */
export function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

const PERMISSION_CODES = new Set(["permission-denied", "storage/unauthorized", "unauthenticated", "storage/unauthenticated"]);

/** German messages for the errors an editor can actually act on. */
export function repositoryError(error: unknown, action: string): Error {
  if (error instanceof FirebaseError) {
    if (PERMISSION_CODES.has(error.code)) {
      return new Error(`${action} nicht erlaubt: Ihre Rolle in diesem Zoo erlaubt diese Änderung nicht.`, { cause: error });
    }
    if (error.code === "unavailable" || error.code === "storage/retry-limit-exceeded") {
      return new Error(`${action} fehlgeschlagen: Keine Verbindung zu Firebase.`, { cause: error });
    }
  }
  return error instanceof Error ? error : new Error(`${action} fehlgeschlagen.`);
}

/** HttpsError messages of our functions are already German and meant for the user. */
export function functionsError(error: unknown): Error {
  if (error instanceof FirebaseError) {
    const message = error.code === "functions/internal" || error.code === "functions/unavailable"
      ? "Der Server ist nicht erreichbar. Bitte später erneut versuchen."
      : error.message;
    return new Error(message, { cause: error });
  }
  return error instanceof Error ? error : new Error("Unbekannter Fehler");
}
