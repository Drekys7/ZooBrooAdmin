import { z } from "zod";
import { ZooIdSchema } from "./zoo-id";

/**
 * Server-side publishing (Cloud Function `publishMap`), shared by the editor and the function.
 *
 * Storage, readable by everyone (storage.rules), written only by the function:
 *
 *   zoos/{zooId}/published/manifest.json                      pointer to the live version (no-cache)
 *   zoos/{zooId}/published/versions/{version}/map-{sha}.json  PublishedZooMap of that version
 *   zoos/{zooId}/published/media/{draft upload path}           copies of the used draft files
 *   zoos/{zooId}/published/rasters/{rasterId}/…               preview.webp (older rasters preview.jpg) and {z}/{x}/{y}.webp tiles
 *
 *   maps/{slug}/manifest.json                                 the same manifest, found by the public address /{slug}
 *
 * Everything except the manifests is immutable: a draft upload path never gets new bytes, and a raster
 * id is the hash of the background file. So a new version only copies files that are new.
 *
 * Firestore, written only by the function:
 *
 *   zoos/{zooId}                       currentVersion, currentContractUrl, currentChecksum, publishedAt, lastReservedVersion
 *   zoos/{zooId}/publications/{version} one record per version (members read it)
 *   publicMaps/{zooId}                  public manifest, same content as manifest.json
 */
export const PublishMapInputSchema = z.object({
  zooId: ZooIdSchema,
  projectId: z.string().min(1, "Die Karte fehlt."),
  /** Revision of the draft the editor saved last; the function refuses if the stored draft differs. */
  expectedDraftRevision: z.number().int().min(1),
});
export type PublishMapInput = z.infer<typeof PublishMapInputSchema>;

export type PublishMapResult = {
  projectId: string;
  version: number;
  publishedAt: string;
  /** Storage path of map.json, for reading the snapshot back. */
  contractPath: string;
  sha256: string;
};

/** Tiles of the background raster, as the visitor map expects them. */
export const RASTER_TILE_SIZE = 512;
export const RASTER_PREVIEW_WIDTH = 1254;

/** Number of zoom levels below full resolution needed until the whole map fits into one tile. */
export function rasterZoomOffset(width: number, height: number): number {
  return Math.max(0, Math.ceil(Math.log2(Math.max(width, height) / RASTER_TILE_SIZE)));
}

export const publishedRoot = (zooId: string) => `zoos/${zooId}/published`;
export const manifestPath = (zooId: string) => `${publishedRoot(zooId)}/manifest.json`;
/** Lets the visitor map find a zoo by its address with one request, without Firestore. */
export const slugManifestPath = (slug: string) => `maps/${slug}/manifest.json`;
/**
 * The file name carries the content hash: a URL never gets other bytes, even if version numbers
 * start again (zoo deleted and created anew with the same id), so "immutable" caching stays safe.
 */
export const contractPath = (zooId: string, version: number, sha256: string) => `${publishedRoot(zooId)}/versions/${version}/map-${sha256.slice(0, 20)}.json`;
export const rasterFolder = (zooId: string, rasterId: string) => `${publishedRoot(zooId)}/rasters/${rasterId}`;

/** Published copy of a draft file; refuses paths outside the zoo's own draft folder. */
export function publishedMediaPath(zooId: string, draftStoragePath: string): string {
  const prefix = `zoos/${zooId}/draft-assets/`;
  const rest = draftStoragePath.startsWith(prefix) ? draftStoragePath.slice(prefix.length) : "";
  if (!rest || rest.split("/").some((segment) => !segment || segment === "." || segment === "..")) {
    throw new Error(`Ungültiger Speicherort einer Datei: ${draftStoragePath}`);
  }
  return `${publishedRoot(zooId)}/media/${rest}`;
}

/**
 * Public download URL of a Storage object through the Firebase Storage API, which applies the
 * storage rules (published files are public). `{z}`, `{x}` and `{y}` stay readable for Leaflet.
 */
export function storageDownloadUrl(apiBase: string, bucket: string, path: string): string {
  const encoded = encodeURIComponent(path).replaceAll("%7Bz%7D", "{z}").replaceAll("%7Bx%7D", "{x}").replaceAll("%7By%7D", "{y}");
  return `${apiBase.replace(/\/$/, "")}/v0/b/${encodeURIComponent(bucket)}/o/${encoded}?alt=media`;
}
