import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteObject, getBytes, ref, uploadBytes } from "firebase/storage";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import { BUCKET, createEnvironment, PLATFORM_ADMIN, seedFirestore, STRANGER, users } from "./setup";

let environment: RulesTestEnvironment;

const PNG = { contentType: "image/png" };
const bytes = (size = 4) => new Uint8Array(size).fill(7);
const draft = (zooId: string, name = "logo.png") => `zoos/${zooId}/draft-assets/logo/${name}`;
const published = (zooId: string) => `zoos/${zooId}/published/1/published-map.json`;

beforeAll(async () => {
  environment = await createEnvironment();
});
afterAll(async () => {
  await environment.cleanup();
});
beforeEach(async () => {
  await environment.clearFirestore();
  await environment.clearStorage();
  await seedFirestore(environment);
  await environment.withSecurityRulesDisabled(async (context) => {
    const storage = context.storage(BUCKET);
    for (const zooId of ["zoo-a", "zoo-b"]) {
      await uploadBytes(ref(storage, draft(zooId)), bytes(), PNG);
      await uploadBytes(ref(storage, published(zooId)), bytes(), { contentType: "application/json" });
    }
  });
});

const as = (uid: string) => environment.authenticatedContext(uid).storage(BUCKET);
const anonymous = () => environment.unauthenticatedContext().storage(BUCKET);

describe("Storage: Entwurfsmedien", () => {
  it("are readable only by members of the same zoo", async () => {
    await assertSucceeds(getBytes(ref(as(users.viewerA.uid), draft("zoo-a"))));
    await assertFails(getBytes(ref(as(users.viewerA.uid), draft("zoo-b"))));
    await assertFails(getBytes(ref(as(STRANGER), draft("zoo-a"))));
    await assertFails(getBytes(ref(anonymous(), draft("zoo-a"))));
    await assertSucceeds(getBytes(ref(environment.authenticatedContext(PLATFORM_ADMIN, { platformAdmin: true }).storage(BUCKET), draft("zoo-b"))));
  });

  it("can be uploaded and deleted by editors of the own zoo only", async () => {
    const editor = as(users.editorA.uid);
    await assertSucceeds(uploadBytes(ref(editor, draft("zoo-a", "map.png")), bytes(), PNG));
    await assertSucceeds(deleteObject(ref(editor, draft("zoo-a"))));
    await assertFails(uploadBytes(ref(editor, draft("zoo-b", "map.png")), bytes(), PNG));
    await assertFails(deleteObject(ref(editor, draft("zoo-b"))));
  });

  it("cannot be changed by viewers, strangers or anonymous users", async () => {
    for (const storage of [as(users.viewerA.uid), as(STRANGER), anonymous()]) {
      await assertFails(uploadBytes(ref(storage, draft("zoo-a", "map.png")), bytes(), PNG));
      await assertFails(deleteObject(ref(storage, draft("zoo-a"))));
    }
  });

  it("accepts only images and WOFF2/TTF fonts within the size limits", async () => {
    const editor = as(users.editorA.uid);
    await assertSucceeds(uploadBytes(ref(editor, draft("zoo-a", "font.woff2")), bytes(), { contentType: "font/woff2" }));
    await assertFails(uploadBytes(ref(editor, draft("zoo-a", "tool.exe")), bytes(), { contentType: "application/x-msdownload" }));
    await assertFails(uploadBytes(ref(editor, draft("zoo-a", "page.html")), bytes(), { contentType: "text/html" }));
    await assertFails(uploadBytes(ref(editor, draft("zoo-a", "big.ttf")), bytes(2 * 1024 * 1024 + 1), { contentType: "font/ttf" }));
  });
});

describe("Storage: veröffentlichte Dateien", () => {
  it("are public and immutable for every client", async () => {
    await assertSucceeds(getBytes(ref(anonymous(), published("zoo-a"))));
    for (const storage of [as(users.ownerA.uid), as(users.editorB.uid), anonymous()]) {
      await assertFails(uploadBytes(ref(storage, published("zoo-a")), bytes(), { contentType: "application/json" }));
      await assertFails(deleteObject(ref(storage, published("zoo-a"))));
    }
  });

  it("include the manifest by address, which nobody but the server writes", async () => {
    await environment.withSecurityRulesDisabled(async (context) => {
      await uploadBytes(ref(context.storage(BUCKET), "maps/zoo-a/manifest.json"), bytes(), { contentType: "application/json" });
    });
    await assertSucceeds(getBytes(ref(anonymous(), "maps/zoo-a/manifest.json")));
    await assertFails(getBytes(ref(anonymous(), "maps/zoo-a/other.json")));
    for (const storage of [as(users.ownerA.uid), anonymous()]) {
      await assertFails(uploadBytes(ref(storage, "maps/zoo-a/manifest.json"), bytes(), { contentType: "application/json" }));
      await assertFails(uploadBytes(ref(storage, "maps/neu/manifest.json"), bytes(), { contentType: "application/json" }));
    }
  });
});
