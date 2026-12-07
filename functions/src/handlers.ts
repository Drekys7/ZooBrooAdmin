import { createHash, randomBytes } from "node:crypto";
import type { Auth } from "firebase-admin/auth";
import type { Bucket } from "@google-cloud/storage";
import { Timestamp, type DocumentReference, type Firestore, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/v2/https";
import type { z } from "zod";
import { ZooRoleSchema, type ZooRole } from "../../src/application/session";
import {
  AcceptInviteInputSchema,
  canInviteRole,
  canManageTeam,
  CreateInviteInputSchema,
  CreateZooInputSchema,
  DescribeInviteInputSchema,
  INVITE_VALID_DAYS,
  ZOO_CREATOR_ROLE,
  type AcceptInviteResult,
  type CreateInviteResult,
  type CreateZooResult,
  type InviteDescription,
} from "../../src/application/zoo-admin";

/** Signed-in user of a callable request, or null for an anonymous call. */
export type Caller = { uid: string; email: string | null; platformAdmin: boolean } | null;
export type Services = {
  db: Firestore;
  auth: Auth;
  /** Default Storage bucket; only publishing needs it. */
  bucket?: () => Bucket;
  /** Base of public download URLs: the Firebase Storage API or its emulator. */
  storageApiBase?: string;
  now?: () => Date;
};

const ROLE_RANK: Record<ZooRole, number> = { viewer: 0, editor: 1, admin: 2, owner: 3 };

export function parse<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new HttpsError("invalid-argument", result.error.issues[0]?.message ?? "Ungültige Eingabe.");
  return result.data;
}

/** Role of the user in the zoo, or null without a (valid) membership. */
export async function memberRole(db: Firestore, zooId: string, uid: string): Promise<ZooRole | null> {
  const role = ZooRoleSchema.safeParse((await db.doc(`zoos/${zooId}/members/${uid}`).get()).get("role"));
  return role.success ? role.data : null;
}

export function signedIn(caller: Caller) {
  if (!caller) throw new HttpsError("unauthenticated", "Bitte zuerst anmelden.");
  return caller;
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Creates an invitation document; only the SHA-256 hash of the token is stored. */
function newInvite(db: Firestore, zooId: string, email: string, role: ZooRole, createdBy: string, now: Date) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + INVITE_VALID_DAYS * 24 * 60 * 60 * 1000);
  const ref = db.collection(`zoos/${zooId}/invites`).doc();
  const data = {
    email,
    role,
    tokenHash: hashToken(token),
    createdBy,
    createdAt: Timestamp.fromDate(now),
    expiresAt: Timestamp.fromDate(expiresAt),
    acceptedAt: null,
  };
  return { ref, token, data, expiresAt: expiresAt.toISOString() };
}

export async function createZoo(services: Services, caller: Caller, data: unknown): Promise<CreateZooResult> {
  const user = signedIn(caller);
  if (!user.platformAdmin) throw new HttpsError("permission-denied", "Nur Plattformadministratoren dürfen Zoos anlegen.");
  const input = parse(CreateZooInputSchema, data);
  const { db } = services;
  const now = services.now?.() ?? new Date();
  const zooRef = db.doc(`zoos/${input.zooId}`);
  const slugRef = db.doc(`slugs/${input.slug}`);
  const creatorRef = db.doc(`zoos/${input.zooId}/members/${user.uid}`);
  const invite = newInvite(db, input.zooId, input.ownerEmail, "owner", user.uid, now);
  await db.runTransaction(async (transaction) => {
    const [zoo, slug] = await transaction.getAll(zooRef, slugRef);
    if (zoo.exists) throw new HttpsError("already-exists", "Diese Zoo-ID ist bereits vergeben.");
    if (slug.exists) throw new HttpsError("already-exists", "Diese Adresse ist bereits vergeben.");
    transaction.create(zooRef, {
      name: input.name,
      slug: input.slug,
      subscriptionStatus: "pilot",
      schemaVersion: 1,
      draftRevision: 0,
      createdAt: Timestamp.fromDate(now),
      createdBy: user.uid,
    });
    transaction.create(slugRef, { zooId: input.zooId });
    transaction.create(invite.ref, invite.data);
    // The creator can set up the zoo right away (see ZOO_CREATOR_ROLE).
    transaction.create(creatorRef, { uid: user.uid, email: user.email, role: ZOO_CREATOR_ROLE, addedAt: Timestamp.fromDate(now), invitedBy: null });
  });
  return { zooId: input.zooId, inviteToken: invite.token, expiresAt: invite.expiresAt, creatorRole: ZOO_CREATOR_ROLE };
}

async function inviterRole(db: Firestore, zooId: string, caller: NonNullable<Caller>): Promise<ZooRole | "platformAdmin"> {
  if (caller.platformAdmin) return "platformAdmin";
  const member = await db.doc(`zoos/${zooId}/members/${caller.uid}`).get();
  const role = ZooRoleSchema.safeParse(member.get("role"));
  if (!member.exists || !role.success || !canManageTeam(role.data)) {
    throw new HttpsError("permission-denied", "Nur Inhaber und Administratoren dürfen einladen.");
  }
  return role.data;
}

export async function createInvite(services: Services, caller: Caller, data: unknown): Promise<CreateInviteResult> {
  const user = signedIn(caller);
  const input = parse(CreateInviteInputSchema, data);
  const { db } = services;
  const zoo = await db.doc(`zoos/${input.zooId}`).get();
  if (!zoo.exists) throw new HttpsError("not-found", "Dieser Zoo existiert nicht.");
  const inviter = await inviterRole(db, input.zooId, user);
  if (!canInviteRole(inviter, input.role)) throw new HttpsError("permission-denied", "Nur Inhaber dürfen weitere Inhaber einladen.");
  const invite = newInvite(db, input.zooId, input.email, input.role, user.uid, services.now?.() ?? new Date());
  await invite.ref.create(invite.data);
  return { inviteId: invite.ref.id, token: invite.token, expiresAt: invite.expiresAt };
}

async function findInvite(db: Firestore, token: string): Promise<QueryDocumentSnapshot> {
  const snapshot = await db.collectionGroup("invites").where("tokenHash", "==", hashToken(token)).limit(1).get();
  const invite = snapshot.docs[0];
  if (!invite || invite.ref.parent.parent?.parent.id !== "zoos") throw new HttpsError("not-found", "Diese Einladung ist ungültig.");
  return invite;
}

function inviteStatus(invite: QueryDocumentSnapshot, now: Date): InviteDescription["status"] {
  if (invite.get("acceptedAt")) return "accepted";
  return (invite.get("expiresAt") as Timestamp).toMillis() <= now.getTime() ? "expired" : "open";
}

export async function describeInvite(services: Services, data: unknown): Promise<InviteDescription> {
  const { token } = parse(DescribeInviteInputSchema, data);
  const invite = await findInvite(services.db, token);
  const zooRef = invite.ref.parent.parent as DocumentReference;
  const zoo = await zooRef.get();
  return {
    zooId: zooRef.id,
    zooName: String(zoo.get("name") ?? zooRef.id),
    email: invite.get("email"),
    role: ZooRoleSchema.parse(invite.get("role")),
    expiresAt: (invite.get("expiresAt") as Timestamp).toDate().toISOString(),
    status: inviteStatus(invite, services.now?.() ?? new Date()),
  };
}

export async function acceptInvite(services: Services, caller: Caller, data: unknown): Promise<AcceptInviteResult> {
  const input = parse(AcceptInviteInputSchema, data);
  const { db, auth } = services;
  const now = services.now?.() ?? new Date();
  const invite = await findInvite(db, input.token);
  const status = inviteStatus(invite, now);
  if (status === "accepted") throw new HttpsError("failed-precondition", "Diese Einladung wurde bereits verwendet.");
  if (status === "expired") throw new HttpsError("failed-precondition", "Diese Einladung ist abgelaufen. Bitte eine neue anfordern.");
  const email: string = invite.get("email");
  const invitedRole = ZooRoleSchema.parse(invite.get("role"));
  const zooRef = invite.ref.parent.parent as DocumentReference;

  let uid: string;
  let accountCreated = false;
  if (caller) {
    if ((caller.email ?? "").toLowerCase() !== email) {
      throw new HttpsError("permission-denied", `Diese Einladung gilt für ${email}. Bitte mit dieser Adresse anmelden.`);
    }
    uid = caller.uid;
  } else {
    if (!input.password) throw new HttpsError("invalid-argument", "Bitte ein Passwort festlegen.");
    const existing = await auth.getUserByEmail(email).catch((error: { code?: string }) => {
      if (error.code === "auth/user-not-found") return null;
      throw error;
    });
    if (existing) throw new HttpsError("already-exists", `Für ${email} gibt es bereits ein Konto. Bitte anmelden und den Einladungslink erneut öffnen.`);
    uid = (await auth.createUser({ email, password: input.password })).uid;
    accountCreated = true;
  }

  const memberRef = db.doc(`${zooRef.path}/members/${uid}`);
  let role = invitedRole;
  let zooName = zooRef.id;
  await db.runTransaction(async (transaction) => {
    const [fresh, member, zoo] = await transaction.getAll(invite.ref, memberRef, zooRef);
    if (fresh.get("acceptedAt")) throw new HttpsError("failed-precondition", "Diese Einladung wurde bereits verwendet.");
    if (!zoo.exists) throw new HttpsError("not-found", "Dieser Zoo existiert nicht mehr.");
    zooName = String(zoo.get("name") ?? zooRef.id);
    // An invitation never lowers an existing role.
    const current = ZooRoleSchema.safeParse(member.get("role"));
    role = current.success && ROLE_RANK[current.data] > ROLE_RANK[invitedRole] ? current.data : invitedRole;
    transaction.set(memberRef, {
      uid,
      email,
      role,
      addedAt: member.get("addedAt") ?? Timestamp.fromDate(now),
      invitedBy: invite.get("createdBy"),
    });
    transaction.update(invite.ref, { acceptedAt: Timestamp.fromDate(now), acceptedBy: uid });
  });
  return { zooId: zooRef.id, zooName, email, role, accountCreated };
}
