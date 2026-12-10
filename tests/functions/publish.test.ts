// publishMap against the Firestore and Storage emulators (`npm run test:firebase`).
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { publishMap } from "../../functions/src/publish";
import type { Caller, Services } from "../../functions/src/handlers";
import { adminServices } from "../../functions/src/services";
import { createCategory, createItem, setBackground } from "../../src/application";
import { createEmptyProject, type MapProject } from "../../src/domain";
import { PublishedZooMapSchema } from "../../src/public-contract";

// sharp is a dependency of the functions package only.
const sharp = createRequire(new URL("../../functions/package.json", import.meta.url))("sharp") as typeof import("../../functions/node_modules/sharp").default;

const PROJECT_ID = "demo-zoobros";
const BUCKET = `${PROJECT_ID}.appspot.com`;
let services: Services;
let bucket: ReturnType<NonNullable<Services["bucket"]>>;

const as = (uid: string): Caller => ({ uid, email: `${uid}@zoo.test`, platformAdmin: false });
const NOW = "2026-12-06T10:00:00.000Z";

/** A plain-colour PNG. */
async function png(width: number, height: number, color: { r: number; g: number; b: number }) {
  return sharp({ create: { width, height, channels: 4, background: { ...color, alpha: 1 } } }).png().toBuffer();
}

function draft(): MapProject {
  let project = setBackground(createEmptyProject({ id: "main", now: NOW }), { assetId: "background", width: 1300, height: 700, now: NOW });
  project = createCategory(project, { id: "animals", name: "Tiere", type: "animal", color: "#4F8F64", defaultIconAssetId: "lion-icon", visible: true });
  project = createItem(project, { id: "lion", categoryId: "animals", title: "Löwe", position: { x: 0.4, y: 0.5 } });
  return { ...project, title: "Testzoo" };
}

/** Writes the draft in the editor's Firestore layout (draft-document.ts) at the given revision. */
async function saveDraft(project: MapProject, draftRevision: number) {
  const { categories, items, events, ...head } = JSON.parse(JSON.stringify(project)) as MapProject;
  const map = services.db.doc("zoos/zoo-nord/maps/main");
  await map.set({ ...head, categoryOrder: categories.map((entry) => entry.id), itemOrder: items.map((entry) => entry.id), eventOrder: events.map((entry) => entry.id), draftRevision });
  for (const [part, entries] of Object.entries({ categories, items, events })) {
    for (const entry of entries) await map.collection(part).doc(entry.id).set(entry);
  }
}

async function uploadAsset(id: string, bytes: Buffer, width: number, height: number) {
  const storagePath = `zoos/zoo-nord/draft-assets/${id}/abcd1234-${id}.png`;
  await bucket.file(storagePath).save(bytes, { contentType: "image/png", resumable: false });
  await services.db.doc(`zoos/zoo-nord/assets/${id}`).set({ id, name: `${id}.png`, mimeType: "image/png", size: bytes.length, kind: "image", width, height, createdAt: NOW, storagePath });
}

async function clear() {
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: "DELETE", headers: { Authorization: "Bearer owner" } });
  for (const prefix of ["zoos/", "maps/"]) await bucket.deleteFiles({ prefix }).catch(() => undefined);
}

async function readJson(path: string) {
  const [bytes] = await bucket.file(path).download();
  return { text: bytes.toString("utf8"), json: JSON.parse(bytes.toString("utf8")) };
}

beforeAll(() => {
  services = { ...adminServices({ projectId: PROJECT_ID, storageBucket: BUCKET }), now: () => new Date(NOW) };
  bucket = services.bucket!();
});

beforeEach(async () => {
  await clear();
  await services.db.doc("zoos/zoo-nord").set({ name: "Testzoo Nord", slug: "testzoo-nord", draftRevision: 0 });
  for (const [uid, role] of [["owner", "owner"], ["editor", "editor"], ["viewer", "viewer"]]) {
    await services.db.doc(`zoos/zoo-nord/members/${uid}`).set({ uid, email: `${uid}@zoo.test`, role });
  }
  await saveDraft(draft(), 3);
  await uploadAsset("background", await png(1300, 700, { r: 40, g: 140, b: 90 }), 1300, 700);
  await uploadAsset("lion-icon", await png(64, 64, { r: 200, g: 120, b: 20 }), 64, 64);
});

const input = { zooId: "zoo-nord", projectId: "main", expectedDraftRevision: 3 };

describe("publishMap", () => {
  it("is reserved for owners, admins and editors of the zoo", async () => {
    await expect(publishMap(services, null, input)).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(publishMap(services, as("viewer"), input)).rejects.toMatchObject({ code: "permission-denied" });
    await expect(publishMap(services, as("stranger"), input)).rejects.toMatchObject({ code: "permission-denied" });
    await expect(publishMap(services, { uid: "platform", email: null, platformAdmin: true }, input)).rejects.toMatchObject({ code: "permission-denied" });
    expect((await services.db.collection("zoos/zoo-nord/publications").get()).empty).toBe(true);
  });

  it("refuses when the stored draft is not the one the editor saved", async () => {
    await expect(publishMap(services, as("editor"), { ...input, expectedDraftRevision: 2 })).rejects.toMatchObject({ code: "aborted" });
    expect((await services.db.collection("zoos/zoo-nord/publications").get()).empty).toBe(true);
    expect((await services.db.doc("publicMaps/zoo-nord").get()).exists).toBe(false);
  });

  it("refuses a draft whose files are missing", async () => {
    await services.db.doc("zoos/zoo-nord/assets/lion-icon").delete();
    await expect(publishMap(services, as("owner"), input)).rejects.toMatchObject({ code: "failed-precondition", message: expect.stringContaining("lion-icon") });
    expect((await services.db.doc("publicMaps/zoo-nord").get()).exists).toBe(false);
  });

  it("publishes snapshot, media, tiles and manifest, all publicly downloadable", async () => {
    const result = await publishMap(services, as("editor"), input);
    expect(result).toMatchObject({ projectId: "main", version: 1, publishedAt: NOW });
    expect(result.contractPath).toBe(`zoos/zoo-nord/published/versions/1/map-${result.sha256.slice(0, 20)}.json`);

    const { text, json } = await readJson(result.contractPath);
    expect(createHash("sha256").update(text).digest("hex")).toBe(result.sha256);
    const snapshot = PublishedZooMapSchema.parse(json);
    expect(snapshot).toMatchObject({ projectId: "main", version: 1, publishedAt: NOW });
    const storageApi = `http://${process.env.FIREBASE_STORAGE_EMULATOR_HOST}/v0/b/${BUCKET}/o/`;
    expect(snapshot.background.url).toBe(`${storageApi}${encodeURIComponent("zoos/zoo-nord/published/media/background/abcd1234-background.png")}?alt=media`);
    expect(snapshot.categories[0].defaultIcon?.url).toContain(encodeURIComponent("zoos/zoo-nord/published/media/lion-icon/"));

    const manifest = (await readJson("zoos/zoo-nord/published/manifest.json")).json;
    expect(manifest).toMatchObject({ zooId: "zoo-nord", projectId: "main", schemaVersion: snapshot.schemaVersion, version: 1, sha256: result.sha256 });
    expect(manifest.raster).toMatchObject({ sourceAssetId: "background", tileSize: 512, minNativeZoom: -2, maxNativeZoom: 0, zoomOffset: 2 });
    expect(manifest.raster.tileUrl).toMatch(/%2F\{z\}%2F\{x\}%2F\{y\}\.webp\?alt=media$/);
    expect((await services.db.doc("publicMaps/zoo-nord").get()).data()).toEqual({ ...manifest, slug: "testzoo-nord" });
    // The visitor map finds the zoo by its address.
    expect((await readJson("maps/testzoo-nord/manifest.json")).json).toEqual(manifest);
    expect((await fetch(`${storageApi}${encodeURIComponent("maps/testzoo-nord/manifest.json")}?alt=media`)).status).toBe(200);
    expect((await services.db.doc("zoos/zoo-nord").get()).data()).toMatchObject({ currentVersion: 1, currentChecksum: result.sha256, publishedAt: NOW });
    expect((await services.db.doc("zoos/zoo-nord/publications/1").get()).data()).toMatchObject({ projectId: "main", version: 1, publishedBy: "editor", draftRevision: 3 });

    // Level 2 = 1300 × 700 → 3 × 2 tiles, level 1 = 650 × 350 → 2 × 1, level 0 → 1, plus the preview.
    const rasterFolder = decodeURIComponent(manifest.raster.previewUrl.slice(storageApi.length).split("?")[0]).replace(/\/preview\.webp$/, "");
    const [files] = await bucket.getFiles({ prefix: `${rasterFolder}/` });
    expect(files.map((file) => file.name.slice(rasterFolder.length + 1)).sort()).toEqual(["0/0/0.webp", "1/0/0.webp", "1/1/0.webp", "2/0/0.webp", "2/0/1.webp", "2/1/0.webp", "2/1/1.webp", "2/2/0.webp", "2/2/1.webp", "preview.webp", "raster.json"]);
    const [edgeTile] = await bucket.file(`${rasterFolder}/2/2/1.webp`).download();
    expect(await sharp(edgeTile).metadata()).toMatchObject({ format: "webp", width: 512, height: 512 });

    // Anyone can download published files through the Storage API (storage.rules).
    const download = await fetch(manifest.contractUrl);
    expect(download.status).toBe(200);
    expect(createHash("sha256").update(await download.text()).digest("hex")).toBe(result.sha256);
    expect((await fetch(manifest.raster.tileUrl.replace("{z}", "0").replace("{x}", "0").replace("{y}", "0"))).status).toBe(200);
  });

  it("numbers versions per zoo and reuses published media and tiles", async () => {
    const first = await publishMap(services, as("owner"), input);
    const [mediaBefore] = await bucket.file("zoos/zoo-nord/published/media/background/abcd1234-background.png").getMetadata();
    const preview = (await readJson("zoos/zoo-nord/published/manifest.json")).json.raster.previewUrl as string;
    await saveDraft({ ...draft(), title: "Geändert" }, 4);
    const second = await publishMap(services, as("owner"), { ...input, expectedDraftRevision: 4 });
    expect([first.version, second.version]).toEqual([1, 2]);
    const manifest = (await readJson("zoos/zoo-nord/published/manifest.json")).json;
    expect(manifest).toMatchObject({ version: 2, sha256: second.sha256 });
    expect((await readJson("maps/testzoo-nord/manifest.json")).json).toEqual(manifest);
    expect(manifest.raster.previewUrl).toBe(preview);
    const [mediaAfter] = await bucket.file("zoos/zoo-nord/published/media/background/abcd1234-background.png").getMetadata();
    expect(mediaAfter.generation).toBe(mediaBefore.generation);
    // Version 1 stays available unchanged.
    expect((await readJson(first.contractPath)).json.version).toBe(1);
    expect((await services.db.collection("zoos/zoo-nord/publications").get()).docs.map((entry) => entry.id).sort()).toEqual(["1", "2"]);
  });
});
