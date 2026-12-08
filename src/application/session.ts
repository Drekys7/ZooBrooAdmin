import { z } from "zod";
import { ZooIdSchema } from "./zoo-id";

/** Role of a user inside one zoo, stored in zoos/{zooId}/members/{uid}. */
export const ZooRoleSchema = z.enum(["owner", "admin", "editor", "viewer"]);
export type ZooRole = z.infer<typeof ZooRoleSchema>;

export const ZooMembershipSchema = z.object({
  zooId: ZooIdSchema,
  zooName: z.string().trim().min(1),
  role: ZooRoleSchema,
  /** Address part of the public visitor map (zoos/{zooId}.slug), when known. */
  slug: z.string().optional(),
  /** Opened by a platform administrator without own membership (read access). */
  viaPlatform: z.boolean().optional(),
});
export type ZooMembership = z.infer<typeof ZooMembershipSchema>;

export type SessionUser = {
  uid: string;
  email: string | null;
  /** Global ZooBroo platform role (custom claim, set only by the Admin SDK). */
  platformAdmin: boolean;
};

/** Sign-in for the shared admin. Errors carry German messages that the UI shows as they are. */
export interface AuthService {
  /** Calls the listener with the current user immediately and on every change. Returns an unsubscribe function. */
  onUserChanged(listener: (user: SessionUser | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  /** Resolves even if no account exists for the address, so it does not reveal registered e-mails. */
  sendPasswordReset(email: string): Promise<void>;
}

export interface MembershipRepository {
  /** All zoos the user belongs to, sorted by zoo name. */
  listForUser(uid: string): Promise<ZooMembership[]>;
  /** Every zoo of the platform as read access (`viaPlatform`); only allowed for platform administrators. */
  listAllZoos(): Promise<ZooMembership[]>;
}

/** Own memberships first; other zoos of the platform are added as read access. */
export function mergePlatformZoos(own: ZooMembership[], all: ZooMembership[]): ZooMembership[] {
  const ownIds = new Set(own.map((entry) => entry.zooId));
  return [...own, ...all.filter((entry) => !ownIds.has(entry.zooId))]
    .sort((left, right) => left.zooName.localeCompare(right.zooName, "de"));
}

export function membershipLabel(membership: Pick<ZooMembership, "role" | "viaPlatform">): string {
  return membership.viaPlatform ? "Plattformzugriff" : ROLE_LABELS[membership.role];
}

export const ROLE_LABELS: Record<ZooRole, string> = {
  owner: "Inhaber",
  admin: "Administrator",
  editor: "Bearbeiter",
  viewer: "Lesezugriff",
};

export function canEditDraft(role: ZooRole): boolean {
  return role !== "viewer";
}
