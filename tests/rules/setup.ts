import { readFileSync } from "node:fs";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { doc, setDoc, setLogLevel } from "firebase/firestore";

// Denied requests are the expected outcome of most tests; keep the SDK's warnings out of the output.
setLogLevel("silent");

export const PROJECT_ID = "demo-zoobros";
export const BUCKET = `gs://${PROJECT_ID}.appspot.com`;

/** Two zoos with one user per role, a stranger without membership and a platform admin. */
export const users = {
  ownerA: { uid: "owner-a", zooId: "zoo-a", role: "owner" },
  adminA: { uid: "admin-a", zooId: "zoo-a", role: "admin" },
  editorA: { uid: "editor-a", zooId: "zoo-a", role: "editor" },
  viewerA: { uid: "viewer-a", zooId: "zoo-a", role: "viewer" },
  ownerB: { uid: "owner-b", zooId: "zoo-b", role: "owner" },
  editorB: { uid: "editor-b", zooId: "zoo-b", role: "editor" },
} as const;

export const STRANGER = "stranger";
export const PLATFORM_ADMIN = "platform-admin";

export async function createEnvironment(): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { rules: readFileSync("firestore.rules", "utf8"), host: "127.0.0.1", port: 8080 },
    storage: { rules: readFileSync("storage.rules", "utf8"), host: "127.0.0.1", port: 9199 },
  });
}

export async function seedFirestore(environment: RulesTestEnvironment) {
  await environment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const zooId of ["zoo-a", "zoo-b"]) {
      await setDoc(doc(db, "zoos", zooId), { name: `Zoo ${zooId}`, slug: zooId, subscriptionStatus: "pilot" });
      await setDoc(doc(db, "zoos", zooId, "maps", "main"), { id: "main", title: "Karte", draftRevision: 1 });
      await setDoc(doc(db, "zoos", zooId, "maps", "main", "items", "lion"), { id: "lion", title: "Löwe" });
      await setDoc(doc(db, "zoos", zooId, "assets", "logo"), { id: "logo", storagePath: `zoos/${zooId}/draft-assets/logo/a-logo.png` });
      await setDoc(doc(db, "zoos", zooId, "secrets", "x"), { value: 1 });
      await setDoc(doc(db, "zoos", zooId, "publications", "1"), { version: 1 });
      await setDoc(doc(db, "publicMaps", zooId), { zooId, currentVersion: 1 });
      await setDoc(doc(db, "slugs", zooId), { zooId });
      await setDoc(doc(db, "zoos", zooId, "invites", "invite-1"), { email: "neu@zoo.test", role: "editor", tokenHash: "hash" });
    }
    await setDoc(doc(db, "domains", "karte.zoo-a.example"), { zooId: "zoo-a" });
    for (const user of Object.values(users)) {
      await setDoc(doc(db, "zoos", user.zooId, "members", user.uid), { uid: user.uid, role: user.role });
    }
  });
}
