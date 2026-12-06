import { FirebaseError, initializeApp } from "firebase/app";
import {
  connectAuthEmulator,
  getAuth,
  onIdTokenChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
} from "firebase/auth";
import { collectionGroup, connectFirestoreEmulator, getDoc, getDocs, getFirestore, query, where, type Firestore } from "firebase/firestore";
import { ZooMembershipSchema, type AuthService, type MembershipRepository, type SessionUser, type ZooMembership } from "../../application";
import type { FirebaseSettings } from "./firebase-settings";

const EMULATOR_HOST = "127.0.0.1";

const AUTH_MESSAGES: Record<string, string> = {
  "auth/invalid-credential": "E-Mail-Adresse oder Passwort ist falsch.",
  "auth/wrong-password": "E-Mail-Adresse oder Passwort ist falsch.",
  "auth/user-not-found": "E-Mail-Adresse oder Passwort ist falsch.",
  "auth/invalid-email": "Bitte eine gültige E-Mail-Adresse eingeben.",
  "auth/missing-email": "Bitte eine E-Mail-Adresse eingeben.",
  "auth/missing-password": "Bitte das Passwort eingeben.",
  "auth/user-disabled": "Dieses Konto ist gesperrt.",
  "auth/too-many-requests": "Zu viele Versuche. Bitte später erneut versuchen.",
  "auth/network-request-failed": "Keine Verbindung zum Anmeldedienst.",
};

function authError(error: unknown): Error {
  if (error instanceof FirebaseError) return new Error(AUTH_MESSAGES[error.code] ?? `Anmeldung fehlgeschlagen (${error.code}).`, { cause: error });
  return error instanceof Error ? error : new Error("Anmeldung fehlgeschlagen.");
}

class FirebaseAuthService implements AuthService {
  constructor(private readonly auth: Auth) {}

  onUserChanged(listener: (user: SessionUser | null) => void): () => void {
    // onIdTokenChanged also fires when custom claims (platformAdmin) change after a token refresh.
    return onIdTokenChanged(this.auth, async (user) => {
      if (!user) return listener(null);
      const token = await user.getIdTokenResult();
      listener({ uid: user.uid, email: user.email, platformAdmin: token.claims.platformAdmin === true });
    });
  }

  async signIn(email: string, password: string): Promise<void> {
    try {
      await signInWithEmailAndPassword(this.auth, email.trim(), password);
    } catch (error) {
      throw authError(error);
    }
  }

  async signOut(): Promise<void> {
    await signOut(this.auth);
  }

  async sendPasswordReset(email: string): Promise<void> {
    try {
      await sendPasswordResetEmail(this.auth, email.trim());
    } catch (error) {
      if (error instanceof FirebaseError && error.code === "auth/user-not-found") return;
      throw authError(error);
    }
  }
}

class FirebaseMembershipRepository implements MembershipRepository {
  constructor(private readonly firestore: Firestore) {}

  async listForUser(uid: string): Promise<ZooMembership[]> {
    const snapshot = await getDocs(query(collectionGroup(this.firestore, "members"), where("uid", "==", uid)));
    const memberships = await Promise.all(snapshot.docs.map(async (member) => {
      const zooRef = member.ref.parent.parent;
      if (!zooRef || zooRef.parent.id !== "zoos") return null;
      const zoo = await getDoc(zooRef);
      const parsed = ZooMembershipSchema.safeParse({ zooId: zooRef.id, zooName: zoo.get("name"), role: member.get("role") });
      if (!parsed.success) console.warn(`Ungültige Mitgliedschaft übersprungen: ${member.ref.path}`);
      return parsed.success ? parsed.data : null;
    }));
    return memberships
      .filter((entry): entry is ZooMembership => entry !== null)
      .sort((left, right) => left.zooName.localeCompare(right.zooName, "de"));
  }
}

export type FirebaseSession = { auth: AuthService; memberships: MembershipRepository };

export function createFirebaseSession(settings: FirebaseSettings): FirebaseSession {
  const app = initializeApp({
    apiKey: settings.apiKey,
    authDomain: settings.authDomain,
    projectId: settings.projectId,
    storageBucket: settings.storageBucket,
    appId: settings.appId,
  });
  const auth = getAuth(app);
  auth.languageCode = "de";
  const firestore = getFirestore(app);
  if (settings.useEmulators) {
    connectAuthEmulator(auth, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(firestore, EMULATOR_HOST, 8080);
  }
  return { auth: new FirebaseAuthService(auth), memberships: new FirebaseMembershipRepository(firestore) };
}
