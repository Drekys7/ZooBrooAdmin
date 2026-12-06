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
import {
  collection,
  collectionGroup,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  query,
  where,
  type Firestore,
  type Timestamp,
} from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions, httpsCallable, type Functions } from "firebase/functions";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import {
  type PublishRepository,
  type ZooId,
  type ZooRepositoryFactory,
  ZooMembershipSchema,
  ZooRoleSchema,
  type AcceptInviteInput,
  type AcceptInviteResult,
  type AuthService,
  type CreateInviteInput,
  type CreateInviteResult,
  type CreateZooInput,
  type CreateZooResult,
  type InviteDescription,
  type MembershipRepository,
  type PendingInvite,
  type SessionUser,
  type ZooAdminService,
  type ZooMember,
  type ZooMembership,
} from "../../application";
import { createFirebaseRepositoryFactory } from "./firebase-repositories";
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
      try {
        const token = await user.getIdTokenResult();
        listener({ uid: user.uid, email: user.email, platformAdmin: token.claims.platformAdmin === true });
      } catch {
        // A stored session whose account was deleted or whose refresh token expired: back to the sign-in form.
        listener(null);
        await signOut(this.auth).catch(() => undefined);
      }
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

  async listAllZoos(): Promise<ZooMembership[]> {
    const snapshot = await getDocs(collection(this.firestore, "zoos"));
    return snapshot.docs
      .map((zoo) => ZooMembershipSchema.safeParse({ zooId: zoo.id, zooName: zoo.get("name"), role: "viewer", viaPlatform: true }))
      .flatMap((parsed) => (parsed.success ? [parsed.data] : []))
      .sort((left, right) => left.zooName.localeCompare(right.zooName, "de"));
  }
}

function functionsError(error: unknown): Error {
  // HttpsError messages of our functions are already German and meant for the user.
  if (error instanceof FirebaseError) {
    const message = error.code === "functions/internal" || error.code === "functions/unavailable"
      ? "Der Server ist nicht erreichbar. Bitte später erneut versuchen."
      : error.message;
    return new Error(message, { cause: error });
  }
  return error instanceof Error ? error : new Error("Unbekannter Fehler");
}

class FirebaseZooAdminService implements ZooAdminService {
  constructor(private readonly firestore: Firestore, private readonly functions: Functions) {}

  private async call<Input, Output>(name: string, input: Input): Promise<Output> {
    try {
      return (await httpsCallable<Input, Output>(this.functions, name)(input)).data;
    } catch (error) {
      throw functionsError(error);
    }
  }

  createZoo(input: CreateZooInput) { return this.call<CreateZooInput, CreateZooResult>("createZoo", input); }
  createInvite(input: CreateInviteInput) { return this.call<CreateInviteInput, CreateInviteResult>("createInvite", input); }
  describeInvite(token: string) { return this.call<{ token: string }, InviteDescription>("describeInvite", { token }); }
  acceptInvite(input: AcceptInviteInput) { return this.call<AcceptInviteInput, AcceptInviteResult>("acceptInvite", input); }

  async listMembers(zooId: string): Promise<ZooMember[]> {
    const snapshot = await getDocs(collection(this.firestore, "zoos", zooId, "members"));
    return snapshot.docs
      .map((member) => ({ uid: member.id, email: typeof member.get("email") === "string" ? member.get("email") : null, role: ZooRoleSchema.safeParse(member.get("role")) }))
      .flatMap((member) => (member.role.success ? [{ uid: member.uid, email: member.email, role: member.role.data }] : []))
      .sort((left, right) => (left.email ?? left.uid).localeCompare(right.email ?? right.uid, "de"));
  }

  async listInvites(zooId: string): Promise<PendingInvite[]> {
    const snapshot = await getDocs(query(collection(this.firestore, "zoos", zooId, "invites"), where("acceptedAt", "==", null)));
    const now = Date.now();
    return snapshot.docs
      .map((invite) => ({ inviteId: invite.id, email: String(invite.get("email")), role: ZooRoleSchema.safeParse(invite.get("role")), expiresAt: (invite.get("expiresAt") as Timestamp).toDate() }))
      .filter((invite) => invite.role.success && invite.expiresAt.getTime() > now)
      .map((invite) => ({ inviteId: invite.inviteId, email: invite.email, role: invite.role.data!, expiresAt: invite.expiresAt.toISOString() }))
      .sort((left, right) => left.expiresAt.localeCompare(right.expiresAt));
  }

  async revokeInvite(zooId: string, inviteId: string): Promise<void> {
    await deleteDoc(doc(this.firestore, "zoos", zooId, "invites", inviteId));
  }
}

export type FirebaseSession = { auth: AuthService; memberships: MembershipRepository; admin: ZooAdminService; repositories: ZooRepositoryFactory };

/** Region of the Cloud Functions (functions/src/index.ts). */
const FUNCTIONS_REGION = "europe-west3";

/**
 * @param publishRepository Where publications of a zoo go until the server-side publish function
 *   exists (step 6); the draft itself is stored in Firestore and Storage.
 */
export function createFirebaseSession(settings: FirebaseSettings, publishRepository: (zooId: ZooId) => PublishRepository): FirebaseSession {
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
  const functions = getFunctions(app, FUNCTIONS_REGION);
  const storage = getStorage(app);
  if (settings.useEmulators) {
    connectAuthEmulator(auth, `http://${EMULATOR_HOST}:9099`, { disableWarnings: true });
    connectFirestoreEmulator(firestore, EMULATOR_HOST, 8080);
    connectFunctionsEmulator(functions, EMULATOR_HOST, 5001);
    connectStorageEmulator(storage, EMULATOR_HOST, 9199);
  }
  return {
    auth: new FirebaseAuthService(auth),
    memberships: new FirebaseMembershipRepository(firestore),
    admin: new FirebaseZooAdminService(firestore, functions),
    repositories: createFirebaseRepositoryFactory(firestore, storage, publishRepository),
  };
}
