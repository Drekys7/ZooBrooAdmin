import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { acceptInvite, createInvite, createZoo, describeInvite, type Caller, type Services } from "../../functions/src/handlers";
import { adminServices } from "../../functions/src/services";

const PROJECT_ID = "demo-zoobros";
let services: Services;

const platform: Caller = { uid: "platform", email: "platform@zoobroo.test", platformAdmin: true };
const as = (uid: string, email: string | null = `${uid}@zoo.test`): Caller => ({ uid, email, platformAdmin: false });
const zooInput = { zooId: "zoo-nord", name: "Testzoo Nord", slug: "testzoo-nord", ownerEmail: "Chefin@Zoo-Nord.test" };

async function clearEmulators() {
  const headers = { Authorization: "Bearer owner" };
  await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: "DELETE", headers });
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`, { method: "DELETE", headers });
}

async function addMember(zooId: string, uid: string, role: string) {
  await services.db.doc(`zoos/${zooId}/members/${uid}`).set({ uid, email: `${uid}@zoo.test`, role });
}

beforeAll(() => {
  services = adminServices({ projectId: PROJECT_ID });
});
beforeEach(clearEmulators);

describe("createZoo", () => {
  it("is reserved for platform administrators", async () => {
    await expect(createZoo(services, null, zooInput)).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(createZoo(services, as("someone"), zooInput)).rejects.toMatchObject({ code: "permission-denied" });
    expect((await services.db.doc("zoos/zoo-nord").get()).exists).toBe(false);
  });

  it("validates the input", async () => {
    await expect(createZoo(services, platform, { ...zooInput, zooId: "Zoo Nord" })).rejects.toMatchObject({ code: "invalid-argument" });
    await expect(createZoo(services, platform, { ...zooInput, slug: "a/b" })).rejects.toMatchObject({ code: "invalid-argument" });
    // Paths the visitor map serves itself can never be a zoo address.
    await expect(createZoo(services, platform, { ...zooInput, slug: "data" })).rejects.toMatchObject({ code: "invalid-argument", message: expect.stringContaining("reserviert") });
    await expect(createZoo(services, platform, { ...zooInput, ownerEmail: "keine-mail" })).rejects.toMatchObject({ code: "invalid-argument" });
    await expect(createZoo(services, platform, { ...zooInput, name: "  " })).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("creates the zoo, reserves the slug and invites the owner", async () => {
    const result = await createZoo(services, platform, zooInput);
    expect(result.zooId).toBe("zoo-nord");
    expect(result.inviteToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await services.db.doc("zoos/zoo-nord").get()).data()).toMatchObject({ name: "Testzoo Nord", slug: "testzoo-nord", subscriptionStatus: "pilot", createdBy: "platform" });
    expect((await services.db.doc("slugs/testzoo-nord").get()).data()).toEqual({ zooId: "zoo-nord" });
    const invites = await services.db.collection("zoos/zoo-nord/invites").get();
    expect(invites.docs.map((entry) => entry.data())).toEqual([expect.objectContaining({ email: "chefin@zoo-nord.test", role: "owner", acceptedAt: null })]);
    expect(JSON.stringify(invites.docs[0].data())).not.toContain(result.inviteToken);
  });

  it("makes the creator an administrator of the new zoo, who becomes owner by accepting the owner invitation", async () => {
    const creator: Caller = { ...platform, email: "chefin@zoo-nord.test" };
    const result = await createZoo(services, creator, zooInput);
    expect(result.creatorRole).toBe("admin");
    expect((await services.db.doc("zoos/zoo-nord/members/platform").get()).data()).toMatchObject({ uid: "platform", email: "chefin@zoo-nord.test", role: "admin", invitedBy: null });
    // The creator was also invited as owner: accepting raises the role, never lowers it.
    await expect(acceptInvite(services, creator, { token: result.inviteToken })).resolves.toMatchObject({ role: "owner" });
    expect((await services.db.doc("zoos/zoo-nord/members/platform").get()).get("role")).toBe("owner");
  });

  it("refuses a taken zoo id or slug", async () => {
    await createZoo(services, platform, zooInput);
    await expect(createZoo(services, platform, { ...zooInput, slug: "anders" })).rejects.toMatchObject({ code: "already-exists" });
    await expect(createZoo(services, platform, { ...zooInput, zooId: "zoo-anders" })).rejects.toMatchObject({ code: "already-exists" });
    expect((await services.db.doc("zoos/zoo-anders").get()).exists).toBe(false);
  });
});

describe("createInvite", () => {
  beforeEach(async () => {
    await createZoo(services, platform, zooInput);
    await addMember("zoo-nord", "owner", "owner");
    await addMember("zoo-nord", "admin", "admin");
    await addMember("zoo-nord", "editor", "editor");
  });

  it("lets owners invite every role and admins every role except owner", async () => {
    await expect(createInvite(services, as("owner"), { zooId: "zoo-nord", email: "neu@zoo.test", role: "owner" })).resolves.toMatchObject({ token: expect.any(String) });
    await expect(createInvite(services, as("admin"), { zooId: "zoo-nord", email: "neu@zoo.test", role: "editor" })).resolves.toMatchObject({ token: expect.any(String) });
    await expect(createInvite(services, as("admin"), { zooId: "zoo-nord", email: "neu@zoo.test", role: "owner" })).rejects.toMatchObject({ code: "permission-denied" });
    await expect(createInvite(services, platform, { zooId: "zoo-nord", email: "neu@zoo.test", role: "owner" })).resolves.toBeDefined();
  });

  it("refuses editors, strangers, anonymous callers and unknown zoos", async () => {
    await expect(createInvite(services, as("editor"), { zooId: "zoo-nord", email: "neu@zoo.test", role: "viewer" })).rejects.toMatchObject({ code: "permission-denied" });
    await expect(createInvite(services, as("stranger"), { zooId: "zoo-nord", email: "neu@zoo.test", role: "viewer" })).rejects.toMatchObject({ code: "permission-denied" });
    await expect(createInvite(services, null, { zooId: "zoo-nord", email: "neu@zoo.test", role: "viewer" })).rejects.toMatchObject({ code: "unauthenticated" });
    await expect(createInvite(services, as("owner"), { zooId: "zoo-sued", email: "neu@zoo.test", role: "viewer" })).rejects.toMatchObject({ code: "not-found" });
  });
});

describe("describeInvite and acceptInvite", () => {
  let ownerToken: string;
  beforeEach(async () => {
    ownerToken = (await createZoo(services, platform, zooInput)).inviteToken;
  });

  it("describes an invitation by its token only", async () => {
    await expect(describeInvite(services, { token: ownerToken })).resolves.toMatchObject({ zooId: "zoo-nord", zooName: "Testzoo Nord", email: "chefin@zoo-nord.test", role: "owner", status: "open" });
    await expect(describeInvite(services, { token: "x".repeat(43) })).rejects.toMatchObject({ code: "not-found" });
    await expect(describeInvite(services, { token: "kurz" })).rejects.toMatchObject({ code: "invalid-argument" });
  });

  it("creates the account with the chosen password and the membership, once", async () => {
    await expect(acceptInvite(services, null, { token: ownerToken })).rejects.toMatchObject({ code: "invalid-argument" });
    await expect(acceptInvite(services, null, { token: ownerToken, password: "kurz" })).rejects.toMatchObject({ code: "invalid-argument" });
    const result = await acceptInvite(services, null, { token: ownerToken, password: "sicheres-passwort" });
    expect(result).toMatchObject({ zooId: "zoo-nord", zooName: "Testzoo Nord", email: "chefin@zoo-nord.test", role: "owner", accountCreated: true });
    const user = await services.auth.getUserByEmail("chefin@zoo-nord.test");
    expect((await services.db.doc(`zoos/zoo-nord/members/${user.uid}`).get()).data()).toMatchObject({ uid: user.uid, email: "chefin@zoo-nord.test", role: "owner", invitedBy: "platform" });
    await expect(describeInvite(services, { token: ownerToken })).resolves.toMatchObject({ status: "accepted" });
    await expect(acceptInvite(services, null, { token: ownerToken, password: "sicheres-passwort" })).rejects.toMatchObject({ code: "failed-precondition" });
  });

  it("asks existing accounts to sign in and accepts only for the invited address", async () => {
    const existing = await services.auth.createUser({ email: "chefin@zoo-nord.test", password: "altes-passwort-1" });
    await expect(acceptInvite(services, null, { token: ownerToken, password: "sicheres-passwort" })).rejects.toMatchObject({ code: "already-exists" });
    await expect(acceptInvite(services, as("other", "jemand@zoo.test"), { token: ownerToken })).rejects.toMatchObject({ code: "permission-denied" });
    const result = await acceptInvite(services, as(existing.uid, "Chefin@Zoo-Nord.test"), { token: ownerToken });
    expect(result).toMatchObject({ role: "owner", accountCreated: false });
    expect((await services.db.doc(`zoos/zoo-nord/members/${existing.uid}`).get()).get("role")).toBe("owner");
  });

  it("never lowers an existing role", async () => {
    await addMember("zoo-nord", "owner-1", "owner");
    const { token } = await createInvite(services, platform, { zooId: "zoo-nord", email: "owner-1@zoo.test", role: "viewer" });
    await expect(acceptInvite(services, as("owner-1"), { token })).resolves.toMatchObject({ role: "owner" });
    expect((await services.db.doc("zoos/zoo-nord/members/owner-1").get()).get("role")).toBe("owner");
  });

  it("rejects expired invitations", async () => {
    const later = { ...services, now: () => new Date(Date.now() + 8 * 24 * 60 * 60 * 1000) };
    await expect(describeInvite(later, { token: ownerToken })).resolves.toMatchObject({ status: "expired" });
    await expect(acceptInvite(later, null, { token: ownerToken, password: "sicheres-passwort" })).rejects.toMatchObject({ code: "failed-precondition" });
  });
});
