import { z } from "zod";

/**
 * Stable tenant id of a zoo. It becomes part of Firestore document paths, Storage paths and local
 * database names, so it is restricted to lowercase letters, digits and inner hyphens (max. 63).
 * It is not the public URL slug: the slug may change before QR codes are printed, the zooId never.
 */
export const ZooIdSchema = z
  .string()
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/, "Ungültige Zoo-ID: nur a–z, 0–9 und Bindestriche, höchstens 63 Zeichen.");

export type ZooId = z.infer<typeof ZooIdSchema>;

export function parseZooId(value: string): ZooId {
  return ZooIdSchema.parse(value);
}
