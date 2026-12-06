import { afterEach, describe, expect, it } from "vitest";
import { setBackground } from "../application";
import { createEmptyProject, MapItemSchema } from "../domain";
import { createLocalApplication, createLocalZoo, LOCAL_ZOO_ID, ZooMapLocalDatabase } from "../infrastructure";
import { describeRepositoryContract } from "./repository-contract";

describeRepositoryContract("Lokal (Dexie)", () => {
  const application = createLocalApplication(`contract-${crypto.randomUUID()}`);
  return { forZoo: application.forZoo, dispose: () => application.close() };
});

const closables: Array<{ close(): void }> = [];
afterEach(() => {
  for (const closable of closables.splice(0)) closable.close();
});

describe("local repositories", () => {
  it("keeps the local zoo in the existing browser database", async () => {
    const databaseName = `legacy-${crypto.randomUUID()}`;
    const zoo = createLocalZoo(databaseName);
    closables.push(zoo);
    expect(zoo.zooId).toBe(LOCAL_ZOO_ID);
    const project = createEmptyProject({ id: "existing", now: "2026-12-01T00:00:00.000Z" });
    await zoo.contentRepository.save(project);
    const database = new ZooMapLocalDatabase(databaseName);
    closables.push(database);
    expect(await database.projects.get("existing")).toEqual(project);
  });

  // Firebase refuses files without an image or font type (storage rules); the local store keeps them.
  it("stores a file without type under a generic MIME type", async () => {
    const zoo = createLocalZoo(`mime-${crypto.randomUUID()}`);
    closables.push(zoo);
    const asset = await zoo.assetRepository.put({ name: "data.bin", kind: "font", blob: new Blob([new Uint8Array([1])]) });
    expect(asset).toMatchObject({ mimeType: "application/octet-stream", width: null, height: null });
    expect((await zoo.assetRepository.get(asset.id))?.asset).toEqual(asset);
  });

  it("returns the same repositories for the same zoo", () => {
    const application = createLocalApplication(`same-${crypto.randomUUID()}`);
    closables.push(application);
    expect(application.forZoo("zoo-a")).toBe(application.forZoo("zoo-a"));
    expect(application.forZoo("zoo-a")).not.toBe(application.forZoo("zoo-b"));
  });

  it("publishes with an editor fact-icon library and preserves used fact icons", async () => {
    const zoo = createLocalZoo(`test-${crypto.randomUUID()}`);
    closables.push(zoo);
    const project = setBackground(createEmptyProject(), { assetId: "map", width: 1000, height: 600 });
    project.mapSettings.factIcons = [{ id: "fact-icon", label: "Schutzstatus" }];
    project.categories = [{ id: "animals", name: "Tiere", type: "animal", color: "#315F4B", defaultIconAssetId: null, visible: true, sortOrder: 0 }];
    project.items = [MapItemSchema.parse({
      id: "animal", categoryId: "animals", type: "animal", title: "Löwe",
      subtitle: "", description: "", visible: true,
      position: { x: 0.5, y: 0.5 }, createdAt: project.createdAt, updatedAt: project.updatedAt,
      facts: [{ id: "status", label: "Status", value: "Gefährdet", iconAssetId: "fact-icon" }],
    })];
    const publication = await zoo.publishRepository.publishDraft(project);
    expect(await zoo.publishRepository.getLatest(project.id)).toEqual(publication);
    const saved = await zoo.publishRepository.getVersion(project.id, publication.version);
    expect(saved?.mapSettings).not.toHaveProperty("factIcons");
    expect(saved?.items[0].facts[0].icon).toEqual({ assetId: "fact-icon", url: "assets/fact-icon" });
    expect(project.mapSettings.factIcons).toEqual([{ id: "fact-icon", label: "Schutzstatus" }]);
  });
});
