import { createHash } from "node:crypto";
import type { Bucket } from "@google-cloud/storage";
import { HttpsError } from "firebase-functions/v2/https";
import {
  buildPublishedSnapshot,
  publishedAssetIds,
} from "../../src/application/publishing";
import {
  contractPath,
  manifestPath,
  publishedMediaPath,
  PublishMapInputSchema,
  RASTER_TILE_SIZE,
  rasterFolder,
  slugManifestPath,
  storageDownloadUrl,
  type PublishMapResult,
} from "../../src/application/server-publishing";
import { ZooSlugSchema } from "../../src/application/zoo-admin";
import type { MapProject } from "../../src/domain/models";
import { assembleDraft, DRAFT_PARTS, documentId, draftRevisionOf, type DraftPart } from "../../src/infrastructure/firebase/draft-document";
import { memberRole, parse, signedIn, type Caller, type Services } from "./handlers";
import { cutRaster, LEGACY_RASTER_PREVIEW_FILE, runLimited } from "./raster";

const PUBLISHER_ROLES = new Set(["owner", "admin", "editor"]);
const IMMUTABLE = "public, max-age=31536000, immutable";
const NO_CACHE = "no-cache, max-age=0";

const sha256 = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");

async function exists(bucket: Bucket, path: string) {
  return (await bucket.file(path).exists())[0];
}

async function save(bucket: Bucket, path: string, bytes: Buffer | string, contentType: string, cacheControl = IMMUTABLE) {
  await bucket.file(path).save(bytes, { resumable: false, contentType, metadata: { cacheControl } });
}

/** Reads map document and entries in one read-only transaction, so the draft is consistent. */
async function readDraft(services: Services, zooId: string, projectId: string, expectedRevision: number) {
  const mapRef = services.db.doc(`zoos/${zooId}/maps/${documentId(projectId)}`);
  return services.db.runTransaction(async (transaction) => {
    const map = await transaction.get(mapRef);
    if (!map.exists) throw new HttpsError("not-found", "Die Karte wurde nicht gefunden.");
    const revision = draftRevisionOf(map.data() ?? {});
    if (revision !== expectedRevision) {
      throw new HttpsError("aborted", "Der Entwurf wurde inzwischen an anderer Stelle geändert. Bitte die Seite neu laden und erneut veröffentlichen.");
    }
    const parts = await Promise.all(DRAFT_PARTS.map((part) => transaction.get(mapRef.collection(part))));
    const entries = Object.fromEntries(DRAFT_PARTS.map((part, index) => [part, parts[index].docs.map((entry) => entry.data())])) as Record<DraftPart, Record<string, unknown>[]>;
    try {
      return { revision, project: assembleDraft(map.data() ?? {}, entries) };
    } catch {
      throw new HttpsError("failed-precondition", "Der gespeicherte Entwurf ist ungültig und kann nicht veröffentlicht werden.");
    }
  }, { readOnly: true });
}

/** Copies the used draft files to their immutable public path; files published before are kept. */
async function publishMedia(services: Services, bucket: Bucket, zooId: string, project: MapProject) {
  let ids: string[];
  try {
    ids = publishedAssetIds(project);
  } catch {
    throw new HttpsError("failed-precondition", "Laden Sie zuerst eine Hintergrundkarte hoch.");
  }
  const media = new Map<string, string>();
  const sources = new Map<string, string>();
  await runLimited(ids.map((assetId) => async () => {
    const metadata = await services.db.doc(`zoos/${zooId}/assets/${documentId(assetId)}`).get();
    const source = metadata.get("storagePath");
    if (!metadata.exists || typeof source !== "string") throw new HttpsError("failed-precondition", `Eine verwendete Datei fehlt in der Medienverwaltung (${assetId}).`);
    const target = publishedMediaPath(zooId, source);
    if (!await exists(bucket, target)) {
      const [bytes] = await download(bucket, source, assetId);
      await save(bucket, target, bytes, String(metadata.get("mimeType") ?? "application/octet-stream"));
    }
    media.set(assetId, target);
    sources.set(assetId, source);
  }), 6);
  return { media, backgroundSource: sources.get(project.backgroundAssetId!)! };
}

function download(bucket: Bucket, path: string, assetId: string) {
  return bucket.file(path).download().catch(() => {
    throw new HttpsError("failed-precondition", `Eine verwendete Datei fehlt im Speicher (${assetId}).`);
  });
}

/**
 * Tiles of the background, shared by every version that uses the same file and size. A draft upload
 * path never gets new bytes, so it identifies the image without downloading it again.
 */
async function publishRaster(bucket: Bucket, zooId: string, backgroundAssetId: string, source: string, width: number, height: number, backgroundColor: string) {
  // The background colour is part of the tiles (partly transparent pixels are mixed with it), so a
  // new colour cuts a new raster.
  const rasterId = sha256(`${source}\n${width}x${height}\n${backgroundColor.toUpperCase()}`).slice(0, 20);
  const folder = rasterFolder(zooId, rasterId);
  const marker = `${folder}/raster.json`;
  if (await exists(bucket, marker)) {
    const [text] = await bucket.file(marker).download();
    const stored = JSON.parse(text.toString("utf8")) as { zoomOffset: number; preview?: string };
    return { rasterId, folder, zoomOffset: Number(stored.zoomOffset), preview: stored.preview ?? LEGACY_RASTER_PREVIEW_FILE };
  }
  const [background] = await download(bucket, source, backgroundAssetId);
  const { zoomOffset, tiles, preview } = await cutRaster(background, width, height, ({ path, bytes, contentType }) => save(bucket, `${folder}/${path}`, bytes, contentType), 8, backgroundColor);
  // Written last: a raster with a marker is complete.
  await save(bucket, marker, JSON.stringify({ width, height, zoomOffset, tiles, preview }), "application/json");
  return { rasterId, folder, zoomOffset, preview };
}

/**
 * Publishes the saved draft of a zoo map as the next version:
 * role check → consistent draft at the revision the editor saved → reserve version → copy media →
 * tiles → PublishedZooMap via `buildPublishedSnapshot` → map.json → publication record, zoo pointer and
 * publicMaps/{zooId} in one transaction → manifest.json.
 */
export async function publishMap(services: Services, caller: Caller, data: unknown): Promise<PublishMapResult> {
  const user = signedIn(caller);
  const input = parse(PublishMapInputSchema, data);
  const { db } = services;
  const role = await memberRole(db, input.zooId, user.uid);
  if (!role || !PUBLISHER_ROLES.has(role)) throw new HttpsError("permission-denied", "Nur Inhaber, Administratoren und Bearbeiter dürfen veröffentlichen.");
  if (!services.bucket || !services.storageApiBase) throw new HttpsError("internal", "Der Speicher ist nicht eingerichtet.");
  const bucket = services.bucket();
  const apiBase = services.storageApiBase;
  const zooRef = db.doc(`zoos/${input.zooId}`);
  if (!(await zooRef.get()).exists) throw new HttpsError("not-found", "Dieser Zoo existiert nicht.");

  const { revision, project } = await readDraft(services, input.zooId, input.projectId, input.expectedDraftRevision);
  const { media, backgroundSource } = await publishMedia(services, bucket, input.zooId, project);
  const raster = await publishRaster(bucket, input.zooId, project.backgroundAssetId!, backgroundSource, project.backgroundWidth!, project.backgroundHeight!, project.backgroundColor);

  // A failed run leaves a gap in the numbers, never two versions with the same number.
  const version = await db.runTransaction(async (transaction) => {
    const zoo = await transaction.get(zooRef);
    const next = Math.max(Number(zoo.get("lastReservedVersion") ?? 0), Number(zoo.get("currentVersion") ?? 0)) + 1;
    transaction.update(zooRef, { lastReservedVersion: next });
    return next;
  });

  const publishedAt = (services.now?.() ?? new Date()).toISOString();
  const url = (path: string) => storageDownloadUrl(apiBase, bucket.name, path);
  const snapshot = buildPublishedSnapshot(project, version, publishedAt, (assetId) => url(media.get(assetId)!));
  const text = JSON.stringify(snapshot);
  const checksum = sha256(text);
  const contract = contractPath(input.zooId, version, checksum);
  await save(bucket, contract, text, "application/json");

  const manifest = {
    zooId: input.zooId,
    projectId: project.id,
    schemaVersion: snapshot.schemaVersion,
    version,
    publishedAt,
    contractUrl: url(contract),
    sha256: checksum,
    raster: {
      sourceAssetId: snapshot.background.assetId,
      previewUrl: url(`${raster.folder}/${raster.preview}`),
      tileUrl: url(`${raster.folder}/{z}/{x}/{y}.webp`),
      tileSize: RASTER_TILE_SIZE,
      minNativeZoom: -raster.zoomOffset,
      maxNativeZoom: 0,
      zoomOffset: raster.zoomOffset,
    },
  };
  const publicRef = db.doc(`publicMaps/${input.zooId}`);
  await db.runTransaction(async (transaction) => {
    const zoo = await transaction.get(zooRef);
    transaction.create(db.doc(`zoos/${input.zooId}/publications/${version}`), {
      projectId: project.id, version, publishedAt, publishedBy: user.uid, draftRevision: revision,
      contractPath: contract, contractUrl: manifest.contractUrl, sha256: checksum, rasterId: raster.rasterId,
    });
    // An older version finishing late never replaces a newer live version.
    if (version > Number(zoo.get("currentVersion") ?? 0)) {
      transaction.update(zooRef, { currentVersion: version, currentContractUrl: manifest.contractUrl, currentChecksum: checksum, publishedAt });
      transaction.set(publicRef, { ...manifest, slug: zoo.get("slug") ?? null });
    }
  });
  // manifest.json mirrors publicMaps/{zooId}; written from the live record, so the newest wins.
  // The copy under maps/{slug}/ is how the visitor map finds the zoo by its address.
  const live = (await publicRef.get()).data();
  if (live) {
    const { slug, ...file } = live;
    const text = JSON.stringify(file);
    await save(bucket, manifestPath(input.zooId), text, "application/json", NO_CACHE);
    if (typeof slug === "string" && ZooSlugSchema.safeParse(slug).success) await save(bucket, slugManifestPath(slug), text, "application/json", NO_CACHE);
  }
  return { projectId: project.id, version, publishedAt, contractPath: contract, sha256: checksum };
}
