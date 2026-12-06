import { FirebaseError } from "firebase/app";

/**
 * Entity ids are free strings in the domain model. Firestore document ids and Storage paths must not
 * contain "/", so they are URI-encoded; the real id stays inside the stored data.
 */
export function documentId(id: string): string {
  const encoded = encodeURIComponent(id);
  if (!encoded || encoded === "." || encoded === ".." || /^__.*__$/.test(encoded)) {
    throw new Error(`Diese ID kann in Firebase nicht gespeichert werden: ${id}`);
  }
  return encoded;
}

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
