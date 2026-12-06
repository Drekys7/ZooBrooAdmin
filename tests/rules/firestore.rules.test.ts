import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createEnvironment, PLATFORM_ADMIN, seedFirestore, STRANGER, users } from "./setup";

let environment: RulesTestEnvironment;

beforeAll(async () => {
  environment = await createEnvironment();
});
afterAll(async () => {
  await environment.cleanup();
});
beforeEach(async () => {
  await environment.clearFirestore();
  await seedFirestore(environment);
});

const as = (uid: string) => environment.authenticatedContext(uid).firestore();
const anonymous = () => environment.unauthenticatedContext().firestore();
const platformAdmin = () => environment.authenticatedContext(PLATFORM_ADMIN, { platformAdmin: true }).firestore();

describe("Firestore: nicht angemeldet", () => {
  it("sees no draft data", async () => {
    const db = anonymous();
    await assertFails(getDoc(doc(db, "zoos/zoo-a")));
    await assertFails(getDoc(doc(db, "zoos/zoo-a/maps/main/items/lion")));
    await assertFails(getDoc(doc(db, "zoos/zoo-a/members/owner-a")));
    await assertFails(getDocs(collectionGroup(db, "members")));
  });

  it("reads only public manifests and domains", async () => {
    const db = anonymous();
    await assertSucceeds(getDoc(doc(db, "publicMaps/zoo-a")));
    await assertSucceeds(getDoc(doc(db, "domains/karte.zoo-a.example")));
    await assertFails(getDoc(doc(db, "zoos/zoo-a/publications/1")));
    await assertFails(setDoc(doc(db, "publicMaps/zoo-a"), { currentVersion: 99 }));
  });
});

describe("Firestore: Veröffentlichungen", () => {
  it("are readable by members of the zoo only", async () => {
    await assertSucceeds(getDoc(doc(as(users.viewerA.uid), "zoos/zoo-a/publications/1")));
    await assertSucceeds(getDocs(collection(as(users.editorA.uid), "zoos/zoo-a/publications")));
    await assertSucceeds(getDoc(doc(platformAdmin(), "zoos/zoo-a/publications/1")));
    await assertFails(getDoc(doc(as(users.viewerA.uid), "zoos/zoo-b/publications/1")));
    await assertFails(getDoc(doc(as(STRANGER), "zoos/zoo-a/publications/1")));
  });
});

describe("Firestore: Mandantentrennung", () => {
  it("lets a member read the own zoo but nothing of another zoo", async () => {
    const db = as(users.viewerA.uid);
    await assertSucceeds(getDoc(doc(db, "zoos/zoo-a")));
    await assertSucceeds(getDoc(doc(db, "zoos/zoo-a/maps/main/items/lion")));
    await assertSucceeds(getDoc(doc(db, "zoos/zoo-a/members/owner-a")));
    await assertFails(getDoc(doc(db, "zoos/zoo-b")));
    await assertFails(getDoc(doc(db, "zoos/zoo-b/maps/main/items/lion")));
    await assertFails(getDoc(doc(db, "zoos/zoo-b/members/owner-b")));
  });

  it("does not let an editor of zoo A write drafts of zoo B", async () => {
    const db = as(users.editorA.uid);
    await assertFails(setDoc(doc(db, "zoos/zoo-b/maps/main/items/tiger"), { title: "Tiger" }));
    await assertFails(updateDoc(doc(db, "zoos/zoo-b/maps/main/items/lion"), { title: "Gehackt" }));
    await assertFails(deleteDoc(doc(db, "zoos/zoo-b/maps/main/items/lion")));
  });

  it("gives a signed-in user without membership no access", async () => {
    const db = as(STRANGER);
    await assertFails(getDoc(doc(db, "zoos/zoo-a")));
    await assertFails(getDoc(doc(db, "zoos/zoo-a/maps/main/items/lion")));
    await assertFails(setDoc(doc(db, "zoos/zoo-a/maps/main/items/tiger"), { title: "Tiger" }));
  });
});

describe("Firestore: Rollen", () => {
  it.each([users.ownerA, users.adminA, users.editorA])("lets $role edit draft content", async (user) => {
    const db = as(user.uid);
    await assertSucceeds(setDoc(doc(db, "zoos/zoo-a/maps/main/items/tiger"), { title: "Tiger" }));
    await assertSucceeds(updateDoc(doc(db, "zoos/zoo-a/maps/main/items/lion"), { title: "Löwin" }));
    await assertSucceeds(setDoc(doc(db, "zoos/zoo-a/maps/main/categories/animals"), { name: "Tiere" }));
    await assertSucceeds(setDoc(doc(db, "zoos/zoo-a/maps/main/events/feeding"), { title: "Fütterung" }));
    await assertSucceeds(setDoc(doc(db, "zoos/zoo-a/assets/logo"), { storagePath: "zoos/zoo-a/draft-assets/logo/logo.png" }));
    await assertSucceeds(updateDoc(doc(db, "zoos/zoo-a/maps/main"), { title: "Neu", draftRevision: 2 }));
    await assertSucceeds(deleteDoc(doc(db, "zoos/zoo-a/maps/main/items/lion")));
  });

  it("keeps viewers read-only", async () => {
    const db = as(users.viewerA.uid);
    await assertSucceeds(getDoc(doc(db, "zoos/zoo-a/maps/main/items/lion")));
    await assertFails(setDoc(doc(db, "zoos/zoo-a/maps/main/items/tiger"), { title: "Tiger" }));
    await assertFails(updateDoc(doc(db, "zoos/zoo-a/maps/main/items/lion"), { title: "Löwin" }));
    await assertFails(deleteDoc(doc(db, "zoos/zoo-a/maps/main/items/lion")));
  });

  it.each([users.ownerA, users.editorA])("does not let $role change zoo data, subscription or roles", async (user) => {
    const db = as(user.uid);
    await assertFails(updateDoc(doc(db, "zoos/zoo-a"), { subscriptionStatus: "active" }));
    await assertFails(updateDoc(doc(db, "zoos/zoo-a"), { slug: "neu" }));
    await assertFails(setDoc(doc(db, "zoos/zoo-new"), { name: "Neuer Zoo" }));
    await assertFails(updateDoc(doc(db, "zoos/zoo-a/members", user.uid), { role: "owner" }));
    await assertFails(setDoc(doc(db, "zoos/zoo-a/members/stranger"), { uid: STRANGER, role: "editor" }));
    await assertFails(setDoc(doc(db, "zoos/zoo-b/members", user.uid), { uid: user.uid, role: "owner" }));
    await assertFails(deleteDoc(doc(db, "zoos/zoo-a/members/viewer-a")));
  });

  it("does not let any client role change publications or public manifests", async () => {
    const db = as(users.ownerA.uid);
    await assertFails(setDoc(doc(db, "zoos/zoo-a/publications/2"), { version: 2 }));
    await assertFails(updateDoc(doc(db, "zoos/zoo-a/publications/1"), { version: 5 }));
    await assertFails(setDoc(doc(db, "publicMaps/zoo-a"), { currentVersion: 2 }));
    await assertFails(setDoc(doc(db, "domains/evil.example"), { zooId: "zoo-a" }));
  });

  it("denies unknown collections inside a zoo even for owners", async () => {
    const db = as(users.ownerA.uid);
    await assertFails(getDoc(doc(db, "zoos/zoo-a/secrets/x")));
    await assertFails(setDoc(doc(db, "zoos/zoo-a/secrets/y"), { value: 2 }));
    // Draft entries live only below a map, not directly in the zoo or in unknown parts of a map.
    await assertFails(setDoc(doc(db, "zoos/zoo-a/items/tiger"), { title: "Tiger" }));
    await assertFails(setDoc(doc(db, "zoos/zoo-a/maps/main/secrets/y"), { value: 2 }));
  });
});

describe("Firestore: Entwurfsrevision und Medien", () => {
  it("accepts a map save only with the next revision", async () => {
    const db = as(users.editorA.uid);
    await assertFails(updateDoc(doc(db, "zoos/zoo-a/maps/main"), { title: "Alt überschrieben" }));
    await assertFails(updateDoc(doc(db, "zoos/zoo-a/maps/main"), { title: "Zurück", draftRevision: 1 }));
    await assertFails(updateDoc(doc(db, "zoos/zoo-a/maps/main"), { title: "Übersprungen", draftRevision: 3 }));
    await assertSucceeds(updateDoc(doc(db, "zoos/zoo-a/maps/main"), { title: "Neu", draftRevision: 2 }));
    await assertFails(setDoc(doc(db, "zoos/zoo-a/maps/second"), { id: "second", draftRevision: 5 }));
    await assertSucceeds(setDoc(doc(db, "zoos/zoo-a/maps/second"), { id: "second", draftRevision: 1 }));
  });

  it("keeps the file of an asset inside the own zoo", async () => {
    const db = as(users.editorA.uid);
    await assertFails(setDoc(doc(db, "zoos/zoo-a/assets/stolen"), { storagePath: "zoos/zoo-b/draft-assets/logo/a-logo.png" }));
    await assertFails(setDoc(doc(db, "zoos/zoo-a/assets/nowhere"), { name: "ohne Datei" }));
    await assertSucceeds(setDoc(doc(db, "zoos/zoo-a/assets/own"), { storagePath: "zoos/zoo-a/draft-assets/own/a-own.png" }));
  });

  it("lets viewers read but not change maps and media", async () => {
    const db = as(users.viewerA.uid);
    await assertSucceeds(getDoc(doc(db, "zoos/zoo-a/maps/main")));
    await assertSucceeds(getDoc(doc(db, "zoos/zoo-a/assets/logo")));
    await assertFails(updateDoc(doc(db, "zoos/zoo-a/maps/main"), { title: "Neu", draftRevision: 2 }));
    await assertFails(deleteDoc(doc(db, "zoos/zoo-a/assets/logo")));
    await assertFails(getDoc(doc(as(users.ownerB.uid), "zoos/zoo-a/assets/logo")));
  });
});

describe("Firestore: eigene Mitgliedschaften", () => {
  it("finds the own memberships across zoos", async () => {
    const db = as(users.editorA.uid);
    const snapshot = await assertSucceeds(getDocs(query(collectionGroup(db, "members"), where("uid", "==", users.editorA.uid))));
    expect(snapshot.docs.map((entry) => entry.ref.path)).toEqual(["zoos/zoo-a/members/editor-a"]);
  });

  it("refuses to list memberships of other users", async () => {
    const db = as(users.editorA.uid);
    await assertFails(getDocs(collectionGroup(db, "members")));
    await assertFails(getDocs(query(collectionGroup(db, "members"), where("uid", "==", users.ownerB.uid))));
  });

  it("lets a user read the own membership document directly", async () => {
    await assertSucceeds(getDoc(doc(as(STRANGER), "zoos/zoo-a/members/stranger")));
  });
});

describe("Firestore: Einladungen und Adressen", () => {
  it.each([users.ownerA, users.adminA])("lets $role see and revoke invitations of the own zoo", async (user) => {
    const db = as(user.uid);
    await assertSucceeds(getDocs(collection(db, "zoos/zoo-a/invites")));
    await assertSucceeds(deleteDoc(doc(db, "zoos/zoo-a/invites/invite-1")));
    await assertFails(getDocs(collection(db, "zoos/zoo-b/invites")));
    await assertFails(deleteDoc(doc(db, "zoos/zoo-b/invites/invite-1")));
  });

  it("never lets clients create or change invitations", async () => {
    const db = as(users.ownerA.uid);
    await assertFails(setDoc(doc(db, "zoos/zoo-a/invites/own"), { email: "x@zoo.test", role: "owner", tokenHash: "h" }));
    await assertFails(updateDoc(doc(db, "zoos/zoo-a/invites/invite-1"), { role: "owner" }));
  });

  it.each([users.editorA, users.viewerA])("hides invitations from $role", async (user) => {
    const db = as(user.uid);
    await assertFails(getDocs(collection(db, "zoos/zoo-a/invites")));
    await assertFails(deleteDoc(doc(db, "zoos/zoo-a/invites/invite-1")));
  });

  it("publishes slugs read-only", async () => {
    await assertSucceeds(getDoc(doc(anonymous(), "slugs/zoo-a")));
    await assertFails(setDoc(doc(as(users.ownerA.uid), "slugs/neu"), { zooId: "zoo-a" }));
    await assertFails(setDoc(doc(platformAdmin(), "slugs/neu"), { zooId: "zoo-a" }));
  });
});

describe("Firestore: Plattformadministrator", () => {
  it("lists all zoos", async () => {
    const snapshot = await assertSucceeds(getDocs(collection(platformAdmin(), "zoos")));
    expect(snapshot.docs.map((entry) => entry.id).sort()).toEqual(["zoo-a", "zoo-b"]);
    await assertFails(getDocs(collection(as(users.ownerA.uid), "zoos")));
  });

  it("reads every zoo but cannot write", async () => {
    const db = platformAdmin();
    await assertSucceeds(getDoc(doc(db, "zoos/zoo-a")));
    await assertSucceeds(getDoc(doc(db, "zoos/zoo-b/maps/main/items/lion")));
    await assertFails(setDoc(doc(db, "zoos/zoo-b/maps/main/items/tiger"), { title: "Tiger" }));
    await assertFails(updateDoc(doc(db, "zoos/zoo-a"), { subscriptionStatus: "active" }));
  });

  it("ignores a forged claim value other than true", async () => {
    const db = environment.authenticatedContext("forged", { platformAdmin: "true" }).firestore();
    await assertFails(getDoc(doc(db, "zoos/zoo-a")));
  });
});
