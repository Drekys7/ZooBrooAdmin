import { z } from "zod";
import { ZooRoleSchema, type ZooRole } from "./session";
import { ZooIdSchema } from "./zoo-id";

/**
 * Requests and results of the platform functions (functions/). Shared by the admin and the
 * Cloud Functions, which bundle this file, so both validate exactly the same input.
 */

/**
 * First path segments the visitor map uses itself (static files, the PWA, later routes); a zoo
 * with such an address would be unreachable. Keep in sync with the visitor client.
 */
export const RESERVED_SLUGS = ["admin", "api", "app", "assets", "data", "index", "manifest", "pwa", "static", "sw", "workbox"] as const;

/** Public address part: https://<host>/<slug>. Fixed before QR codes are printed. */
export const ZooSlugSchema = z
  .string()
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/, "Ungültige Adresse: nur a–z, 0–9 und Bindestriche, höchstens 63 Zeichen.")
  .refine((slug) => !(RESERVED_SLUGS as readonly string[]).includes(slug), "Diese Adresse ist reserviert. Bitte eine andere wählen.");

/**
 * Public address of a zoo's visitor map: `{baseUrl}/{slug}`. Null when the visitor map's address
 * is not configured (local mode) or the slug is missing or invalid, so no wrong link is shown.
 */
export function publicMapUrl(baseUrl: string | undefined, slug: string | undefined): string | null {
  const base = baseUrl?.trim().replace(/\/+$/, "");
  if (!base || !slug || !ZooSlugSchema.safeParse(slug).success) return null;
  try {
    const url = new URL(base);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  } catch {
    return null;
  }
  return `${base}/${slug}`;
}

export const EmailSchema = z.string().trim().toLowerCase().email("Bitte eine gültige E-Mail-Adresse eingeben.");

export const PASSWORD_MIN_LENGTH = 10;
export const PasswordSchema = z.string().min(PASSWORD_MIN_LENGTH, `Das Passwort muss mindestens ${PASSWORD_MIN_LENGTH} Zeichen lang sein.`).max(128);

export const INVITE_VALID_DAYS = 7;

export const CreateZooInputSchema = z.object({
  zooId: ZooIdSchema,
  name: z.string().trim().min(1, "Bitte einen Namen eingeben.").max(100),
  slug: ZooSlugSchema,
  ownerEmail: EmailSchema,
});
export type CreateZooInput = z.infer<typeof CreateZooInputSchema>;
export type CreateZooResult = { zooId: string; inviteToken: string; expiresAt: string; creatorRole: ZooRole };

/**
 * Whoever creates a zoo (the ZooBroo team) becomes its administrator at once, so the map can be set
 * up before the zoo's own owner takes over. Visible in "Team" like any member and removable later;
 * the owner stays the person invited from the zoo.
 */
export const ZOO_CREATOR_ROLE: ZooRole = "admin";

export const CreateInviteInputSchema = z.object({
  zooId: ZooIdSchema,
  email: EmailSchema,
  role: ZooRoleSchema,
});
export type CreateInviteInput = z.infer<typeof CreateInviteInputSchema>;
export type CreateInviteResult = { inviteId: string; token: string; expiresAt: string };

export const InviteTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32,128}$/, "Ungültiger Einladungslink.");

export const DescribeInviteInputSchema = z.object({ token: InviteTokenSchema });
export type InviteDescription = {
  zooId: string;
  zooName: string;
  email: string;
  role: ZooRole;
  expiresAt: string;
  status: "open" | "accepted" | "expired";
};

export const AcceptInviteInputSchema = z.object({
  token: InviteTokenSchema,
  /** Only for a new account: the invited person sets the password with the invitation. */
  password: PasswordSchema.optional(),
});
export type AcceptInviteInput = z.infer<typeof AcceptInviteInputSchema>;
export type AcceptInviteResult = { zooId: string; zooName: string; email: string; role: ZooRole; accountCreated: boolean };

export type ZooMember = { uid: string; email: string | null; role: ZooRole };
export type PendingInvite = { inviteId: string; email: string; role: ZooRole; expiresAt: string };

/** Only an owner may hand out the owner role; admins invite admins, editors and viewers. */
export function canInviteRole(inviter: ZooRole | "platformAdmin", role: ZooRole): boolean {
  if (inviter === "platformAdmin" || inviter === "owner") return true;
  return inviter === "admin" && role !== "owner";
}

export function canManageTeam(role: ZooRole): boolean {
  return role === "owner" || role === "admin";
}

/** Platform administration (Firebase mode only). */
export interface ZooAdminService {
  createZoo(input: CreateZooInput): Promise<CreateZooResult>;
  createInvite(input: CreateInviteInput): Promise<CreateInviteResult>;
  describeInvite(token: string): Promise<InviteDescription>;
  acceptInvite(input: AcceptInviteInput): Promise<AcceptInviteResult>;
  listMembers(zooId: string): Promise<ZooMember[]>;
  listInvites(zooId: string): Promise<PendingInvite[]>;
  revokeInvite(zooId: string, inviteId: string): Promise<void>;
}

/** Suggests a zoo id / slug from a zoo name: "Zoo Osnabrück" -> "zoo-osnabrueck". */
export function suggestSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
    .normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63)
    .replace(/-+$/g, "");
}

/** Link the invited person opens; the token is the only secret and is never stored in plain text. */
export function inviteLink(origin: string, token: string): string {
  return `${origin.replace(/\/$/, "")}/?invite=${encodeURIComponent(token)}`;
}
