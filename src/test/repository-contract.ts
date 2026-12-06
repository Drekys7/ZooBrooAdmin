import { afterEach, describe, expect, it, vi } from "vitest";
import { setBackground, type ZooRepositories, type ZooRepositoryFactory } from "../application";
import { createEmptyProject, type MapProject } from "../domain";

/**
 * Shared contract for every repository backend (local Dexie now, Firebase later).
 * A backend passes only if it behaves the same way and keeps zoos strictly apart.
 */
export type RepositoryContractBackend = ZooRepositoryFactory & {
  dispose(): void | Promise<void>;
};

/** Test files are PNGs: the Firebase storage rules accept only images and fonts. */
const png = (...bytes: number[]) => new Blob([new Uint8Array(bytes)], { type: "image/png" });

function readBytes(blob: Blob): Promise<number[]> {
  // Node (Firebase contract run) has no FileReader; jsdom's Blob has no arrayBuffer().
  if (typeof blob.arrayBuffer === "function" && typeof FileReader === "undefined") {
    return blob.arrayBuffer().then((buffer) => [...new Uint8Array(buffer)]);
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Unable to read blob"));
    reader.onload = () => resolve([...new Uint8Array(reader.result as ArrayBuffer)]);
    reader.readAsArrayBuffer(blob);
  });
}

function project(id: string, title: string, now = "2026-12-01T00:00:00.000Z"): MapProject {
  const value = setBackground(createEmptyProject({ id, now }), { assetId: "map", width: 2000, height: 1000, now });
  return { ...value, title };
}

export function describeRepositoryContract(name: string, createBackend: () => RepositoryContractBackend | Promise<RepositoryContractBackend>) {
  describe(`${name}: Repository-Vertrag`, () => {
    const backends: RepositoryContractBackend[] = [];
    const open = async (): Promise<{ a: ZooRepositories; b: ZooRepositories; backend: RepositoryContractBackend }> => {
      const backend = await createBackend();
      backends.push(backend);
      return { backend, a: backend.forZoo("zoo-a"), b: backend.forZoo("zoo-b") };
    };

    afterEach(async () => {
      vi.useRealTimers();
      for (const backend of backends.splice(0)) await backend.dispose();
    });

    describe("Zoo-Kontext", () => {
      it("binds every repository to the requested zoo", async () => {
        const { a } = await open();
        expect(a.zooId).toBe("zoo-a");
        expect([a.contentRepository.zooId, a.assetRepository.zooId, a.publishRepository.zooId]).toEqual(["zoo-a", "zoo-a", "zoo-a"]);
      });

      it.each(["", "Zoo-A", "zoo_a", "zoo/a", "../zoo", "-zoo", "zoo-", "a".repeat(64)])("rejects the invalid zoo id %j", async (zooId) => {
        const { backend } = await open();
        expect(() => backend.forZoo(zooId)).toThrow();
      });
    });

    describe("ContentRepository", () => {
      it("saves, reads, overwrites and deletes a project", async () => {
        const { a } = await open();
        const repository = a.contentRepository;
        expect(await repository.get("map")).toBeUndefined();
        const original = project("map", "Entwurf");
        await repository.save(original);
        expect(await repository.get("map")).toEqual(original);
        const changed = { ...original, title: "Geändert", updatedAt: "2026-12-02T00:00:00.000Z" };
        await repository.save(changed);
        expect(await repository.get("map")).toEqual(changed);
        await repository.delete("map");
        expect(await repository.get("map")).toBeUndefined();
        await expect(repository.delete("map")).resolves.toBeUndefined();
      });

      it("stores a copy, not the caller's object", async () => {
        const { a } = await open();
        const value = project("map", "Original");
        await a.contentRepository.save(value);
        value.title = "Nachträglich verändert";
        expect((await a.contentRepository.get("map"))?.title).toBe("Original");
      });

      it("lists projects with the most recently updated first", async () => {
        const { a } = await open();
        await a.contentRepository.save(project("old", "Alt", "2026-12-01T00:00:00.000Z"));
        await a.contentRepository.save(project("new", "Neu", "2026-12-03T00:00:00.000Z"));
        await a.contentRepository.save(project("mid", "Mitte", "2026-12-02T00:00:00.000Z"));
        expect((await a.contentRepository.list()).map((entry) => entry.id)).toEqual(["new", "mid", "old"]);
      });

      it("keeps projects of different zoos apart, even with the same project id", async () => {
        const { a, b } = await open();
        await a.contentRepository.save(project("map", "Zoo A"));
        expect(await b.contentRepository.get("map")).toBeUndefined();
        expect(await b.contentRepository.list()).toEqual([]);
        await b.contentRepository.save(project("map", "Zoo B"));
        expect((await a.contentRepository.get("map"))?.title).toBe("Zoo A");
        expect((await b.contentRepository.get("map"))?.title).toBe("Zoo B");
        await b.contentRepository.delete("map");
        expect((await a.contentRepository.get("map"))?.title).toBe("Zoo A");
      });
    });

    describe("AssetRepository", () => {
      it("stores metadata and the exact bytes", async () => {
        const { a } = await open();
        const blob = new Blob([new Uint8Array([0, 128, 255])], { type: "image/png" });
        const asset = await a.assetRepository.put({ id: "icon", name: "icon.png", kind: "icon", blob, width: 512, height: 256 });
        expect(asset).toMatchObject({ id: "icon", name: "icon.png", kind: "icon", mimeType: "image/png", size: 3, width: 512, height: 256 });
        const stored = await a.assetRepository.get("icon");
        expect(stored?.asset).toEqual(asset);
        expect(stored?.blob.type).toBe("image/png");
        expect(await readBytes(stored!.blob)).toEqual([0, 128, 255]);
      });

      it("generates an id, takes the MIME type of the file and null dimensions", async () => {
        const { a } = await open();
        const asset = await a.assetRepository.put({ name: "foto.png", kind: "image", blob: png(1) });
        expect(asset.id).not.toBe("");
        expect(asset).toMatchObject({ mimeType: "image/png", width: null, height: null });
        expect((await a.assetRepository.get(asset.id))?.asset).toEqual(asset);
      });

      it("rejects a second asset with the same id and keeps the first", async () => {
        const { a } = await open();
        await a.assetRepository.put({ id: "icon", name: "first.png", kind: "icon", blob: png(1) });
        await expect(a.assetRepository.put({ id: "icon", name: "second.png", kind: "icon", blob: png(2) })).rejects.toThrow();
        expect((await a.assetRepository.get("icon"))?.asset.name).toBe("first.png");
        expect(await readBytes((await a.assetRepository.get("icon"))!.blob)).toEqual([1]);
      });

      it("lists the newest asset first and deletes assets", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        const { a } = await open();
        for (const [index, id] of ["first", "second", "third"].entries()) {
          vi.setSystemTime(new Date(Date.UTC(2026, 11, 1 + index)));
          await a.assetRepository.put({ id, name: `${id}.png`, kind: "icon", blob: png(index) });
        }
        expect((await a.assetRepository.list()).map((asset) => asset.id)).toEqual(["third", "second", "first"]);
        await a.assetRepository.delete("second");
        expect(await a.assetRepository.get("second")).toBeUndefined();
        expect((await a.assetRepository.list()).map((asset) => asset.id)).toEqual(["third", "first"]);
        await expect(a.assetRepository.delete("second")).resolves.toBeUndefined();
      });

      it("keeps assets of different zoos apart, even with the same asset id", async () => {
        const { a, b } = await open();
        await a.assetRepository.put({ id: "logo", name: "a.png", kind: "icon", blob: png(10) });
        expect(await b.assetRepository.get("logo")).toBeUndefined();
        expect(await b.assetRepository.list()).toEqual([]);
        await b.assetRepository.put({ id: "logo", name: "b.png", kind: "icon", blob: png(20, 21) });
        expect(await readBytes((await a.assetRepository.get("logo"))!.blob)).toEqual([10]);
        expect(await readBytes((await b.assetRepository.get("logo"))!.blob)).toEqual([20, 21]);
        await b.assetRepository.delete("logo");
        expect((await a.assetRepository.get("logo"))?.asset.name).toBe("a.png");
      });
    });

    describe("PublishRepository", () => {
      it("keeps versions immutable, lists them newest first and finds the latest", async () => {
        const { a } = await open();
        const map = project("map", "Karte");
        expect(await a.publishRepository.getLatest("map")).toBeUndefined();
        const first = await a.publishRepository.publishDraft(map, { publishedAt: "2026-12-01T01:00:00.000Z" });
        const second = await a.publishRepository.publishDraft({ ...map, title: "Neu" }, { publishedAt: "2026-12-01T02:00:00.000Z" });
        expect(first).toEqual({ projectId: "map", version: 1, publishedAt: "2026-12-01T01:00:00.000Z" });
        expect(second.version).toBe(2);
        expect(await a.publishRepository.getLatest("map")).toEqual(second);
        expect(await a.publishRepository.getVersion("map", 1)).toMatchObject({ projectId: "map", version: 1, publishedAt: "2026-12-01T01:00:00.000Z" });
        expect(await a.publishRepository.getVersion("map", 3)).toBeUndefined();
        expect((await a.publishRepository.list("map")).map((entry) => entry.version)).toEqual([2, 1]);
        expect(await a.publishRepository.getLatest("other-map")).toBeUndefined();
        expect(await a.publishRepository.list("other-map")).toEqual([]);
      });

      it("counts versions per zoo and keeps publications apart", async () => {
        const { a, b } = await open();
        const map = project("map", "Karte");
        await a.publishRepository.publishDraft(map, { publishedAt: "2026-12-01T01:00:00.000Z" });
        await a.publishRepository.publishDraft(map, { publishedAt: "2026-12-01T02:00:00.000Z" });
        expect(await b.publishRepository.getLatest("map")).toBeUndefined();
        const own = await b.publishRepository.publishDraft(map, { publishedAt: "2026-12-01T03:00:00.000Z" });
        expect(own.version).toBe(1);
        expect((await b.publishRepository.list("map")).map((entry) => entry.version)).toEqual([1]);
        expect((await a.publishRepository.getLatest("map"))?.version).toBe(2);
        expect((await a.publishRepository.getVersion("map", 1))?.publishedAt).toBe("2026-12-01T01:00:00.000Z");
        expect((await b.publishRepository.getVersion("map", 1))?.publishedAt).toBe("2026-12-01T03:00:00.000Z");
      });
    });
  });
}
