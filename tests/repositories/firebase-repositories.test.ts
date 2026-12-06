// Firebase repositories against the emulators, signed in like the editor and under the real
// security rules. Runs with `npm run test:firebase`.
import "fake-indexeddb/auto";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, signInWithEmailAndPassword } from "firebase/auth";
import { collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, setDoc, setLogLevel } from "firebase/firestore";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createCategory, createItem, DraftConflictError, setBackground, type ZooRepositoryFactory } from "../../src/application";
import { createEmptyProject, type MapProject } from "../../src/domain";
import { createLocalApplication } from "../../src/infrastructure";
import { createFirebaseRepositoryFactory } from "../../src/infrastructure/firebase/firebase-repositories";
import { describeRepositoryContract } from "../../src/test/repository-contract";

setLogLevel("silent");

const PROJECT_ID = "demo-zoobros";
const BUCKET = `${PROJECT_ID}.appspot.com`;
const AUTH = "http://127.0.0.1:9099";
// Emulator-only test password, like scripts/seed-emulators.mjs.
const PASSWORD = "zoobroo-test-123";
const accounts = {
  owner: { email: "owner@repositories.test", uid: "", memberships: { "zoo-a": "owner", "zoo-b": "owner" } },
  viewer: { email: "viewer@repositories.test", uid: "", memberships: { "zoo-a": "viewer" } },
};

let environment: RulesTestEnvironment;

async function emulator(method: string, url: string, body?: unknown) {
  const response = await fetch(url, { method, headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!response.ok) throw new Error(`${method} ${url}: ${response.status} ${await response.text()}`);
  return response.json() as Promise<Record<string, unknown>>;
}

/** Empty draft data, the two zoos and the memberships of the test accounts. */
async function seed() {
  await environment.clearFirestore();
  await environment.clearStorage();
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const zooId of ["zoo-a", "zoo-b"]) await setDoc(doc(db, "zoos", zooId), { name: zooId, slug: zooId, subscriptionStatus: "pilot" });
    for (const account of Object.values(accounts)) {
      for (const [zooId, role] of Object.entries(account.memberships)) {
        await setDoc(doc(db, "zoos", zooId, "members", account.uid), { uid: account.uid, email: account.email, role });
      }
    }
  });
}

type Session = ZooRepositoryFactory & { dispose(): Promise<void>; firestore: ReturnType<typeof getFirestore> };
const sessions: Session[] = [];

/** The editor's setup: one Firebase app per window, signed in, publications in the browser. */
async function signIn(account: keyof typeof accounts): Promise<Session> {
  const app = initializeApp({ apiKey: "demo-api-key", projectId: PROJECT_ID, storageBucket: BUCKET, authDomain: `${PROJECT_ID}.firebaseapp.com` }, `test-${crypto.randomUUID()}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, AUTH, { disableWarnings: true });
  await signInWithEmailAndPassword(auth, accounts[account].email, PASSWORD);
  const firestore = getFirestore(app);
  connectFirestoreEmulator(firestore, "127.0.0.1", 8080);
  const storage = getStorage(app);
  connectStorageEmulator(storage, "127.0.0.1", 9199);
  const publications = createLocalApplication(`firebase-publications-${crypto.randomUUID()}`);
  const factory = createFirebaseRepositoryFactory(firestore, storage, (zooId) => publications.forZoo(zooId).publishRepository);
  let disposed = false;
  const session: Session = {
    firestore,
    forZoo: factory.forZoo,
    // The contract suite and this file both clean up; the second call does nothing.
    dispose: async () => {
      if (disposed) return;
      disposed = true;
      publications.close();
      await deleteApp(app);
    },
  };
  sessions.push(session);
  return session;
}

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
    storage: { rules: readFileSync("storage.rules", "utf8"), host: "127.0.0.1", port: 9199 },
  });
  await emulator("DELETE", `${AUTH}/emulator/v1/projects/${PROJECT_ID}/accounts`);
  for (const account of Object.values(accounts)) {
    const created = await emulator("POST", `${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`, { email: account.email, password: PASSWORD, returnSecureToken: true });
    account.uid = String(created.localId);
  }
});
afterAll(async () => {
  await environment.cleanup();
});
afterEach(async () => {
  for (const session of sessions.splice(0)) await session.dispose();
});

describeRepositoryContract("Firebase (Emulatoren)", async () => {
  await seed();
  return signIn("owner");
});

function map(itemIds: string[], title = "Karte"): MapProject {
  const now = "2026-12-01T00:00:00.000Z";
  let project = setBackground(createEmptyProject({ id: "map", now }), { assetId: "map", width: 2000, height: 1000, now });
  project = createCategory(project, { id: "animals", name: "Tiere", type: "animal", color: "#4F8F64", defaultIconAssetId: null, visible: true });
  for (const [index, id] of itemIds.entries()) project = createItem(project, { id, categoryId: "animals", title: id, position: { x: 0.1 * (index + 1), y: 0.5 } });
  return { ...project, title };
}

describe("Firebase-Entwurf", () => {
  beforeEach(seed);

  it("refuses to overwrite a change made in another window", async () => {
    const one = (await signIn("owner")).forZoo("zoo-a").contentRepository;
    const two = (await signIn("owner")).forZoo("zoo-a").contentRepository;
    const draft = map(["lion"]);
    await one.save(draft);
    const loaded = (await two.get("map"))!;
    await two.save({ ...loaded, title: "Aus Fenster zwei" });
    await expect(one.save({ ...draft, title: "Aus Fenster eins" })).rejects.toBeInstanceOf(DraftConflictError);
    expect((await two.get("map"))?.title).toBe("Aus Fenster zwei");
    // A fresh read picks up the current revision; saving works again.
    const reloaded = (await one.get("map"))!;
    await one.save({ ...reloaded, title: "Nach dem Neuladen" });
    expect((await two.get("map"))?.title).toBe("Nach dem Neuladen");
  });

  it("stores entries as documents, keeps their order and removes deleted ones", async () => {
    const session = await signIn("owner");
    const repository = session.forZoo("zoo-a").contentRepository;
    await repository.save(map(["c", "a", "b"]));
    const reordered = map(["b", "c"]);
    await repository.save(reordered);
    expect((await repository.get("map"))?.items.map((item) => item.id)).toEqual(["b", "c"]);
    const mapDoc = await getDoc(doc(session.firestore, "zoos/zoo-a/maps/map"));
    expect(mapDoc.data()).toMatchObject({ draftRevision: 2, itemOrder: ["b", "c"], categoryOrder: ["animals"] });
    expect(mapDoc.data()).not.toHaveProperty("items");
    const items = await getDocs(collection(session.firestore, "zoos/zoo-a/maps/map/items"));
    expect(items.docs.map((entry) => entry.id).sort()).toEqual(["b", "c"]);
  });

  it("encodes ids that are not valid document names", async () => {
    const repository = (await signIn("owner")).forZoo("zoo-a").contentRepository;
    const draft = map(["gehege/nord"]);
    await repository.save(draft);
    expect((await repository.get("map"))?.items.map((item) => item.id)).toEqual(["gehege/nord"]);
  });

  it("keeps the file of an asset in the zoo's own storage folder", async () => {
    const session = await signIn("owner");
    const asset = await session.forZoo("zoo-a").assetRepository.put({ id: "logo", name: "Logo Zoo Ä.png", kind: "image", blob: new Blob([new Uint8Array([1, 2])], { type: "image/png" }) });
    const metadata = await getDoc(doc(session.firestore, "zoos/zoo-a/assets/logo"));
    expect(String(metadata.get("storagePath"))).toMatch(/^zoos\/zoo-a\/draft-assets\/logo\/[a-z0-9]{8}-Logo_Zoo_A\.png$/i);
    expect(metadata.data()).toMatchObject({ ...asset });
  });

  it("refuses files that are neither images nor fonts and leaves no metadata", async () => {
    const assets = (await signIn("owner")).forZoo("zoo-a").assetRepository;
    await expect(assets.put({ id: "doc", name: "plan.pdf", kind: "image", blob: new Blob([new Uint8Array([1])], { type: "application/pdf" }) })).rejects.toThrow("nicht erlaubt");
    expect(await assets.get("doc")).toBeUndefined();
    expect(await assets.list()).toEqual([]);
  });

  it("lets a viewer read the draft but not change it", async () => {
    const owner = (await signIn("owner")).forZoo("zoo-a");
    await owner.contentRepository.save(map(["lion"]));
    await owner.assetRepository.put({ id: "logo", name: "logo.png", kind: "image", blob: new Blob([new Uint8Array([1])], { type: "image/png" }) });
    const viewer = (await signIn("viewer")).forZoo("zoo-a");
    const draft = (await viewer.contentRepository.get("map"))!;
    expect(draft.items.map((item) => item.id)).toEqual(["lion"]);
    expect((await viewer.assetRepository.get("logo"))?.asset.name).toBe("logo.png");
    await expect(viewer.contentRepository.save({ ...draft, title: "Vom Betrachter" })).rejects.toThrow("nicht erlaubt");
    await expect(viewer.assetRepository.put({ name: "x.png", kind: "image", blob: new Blob([new Uint8Array([1])], { type: "image/png" }) })).rejects.toThrow("nicht erlaubt");
    await expect(viewer.assetRepository.delete("logo")).rejects.toThrow("nicht erlaubt");
    expect((await owner.contentRepository.get("map"))?.title).toBe("Karte");
  });

  it("does not open zoos without membership", async () => {
    const viewer = (await signIn("viewer")).forZoo("zoo-b");
    await expect(viewer.contentRepository.list()).rejects.toThrow("nicht erlaubt");
    await expect(viewer.assetRepository.list()).rejects.toThrow("nicht erlaubt");
  });
});
