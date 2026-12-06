import {
  collection,
  doc,
  getDoc,
  getDocs,
  runTransaction,
  writeBatch,
  type DocumentData,
  type DocumentReference,
  type Firestore,
} from "firebase/firestore";
import { MapProjectSchema, type MapProject } from "../../domain";
import { DraftConflictError, type ContentRepository, type ZooId } from "../../application";
import { documentId, plain, repositoryError } from "./firestore-paths";

/**
 * Draft layout in Firestore:
 *
 *   zoos/{zooId}/maps/{projectId}               project fields, entry order, draftRevision
 *   zoos/{zooId}/maps/{projectId}/categories/{id}
 *   zoos/{zooId}/maps/{projectId}/items/{id}
 *   zoos/{zooId}/maps/{projectId}/events/{id}
 *
 * Entries are separate documents, so moving one marker writes one item document plus the map
 * document instead of the whole project, and a large zoo stays far below the 1 MiB document limit.
 * The order of the lists lives in the map document; entry documents missing from it are ignored
 * (leftovers of an interrupted save never reappear).
 *
 * Every save runs in a transaction that checks `draftRevision`: if the draft changed since this
 * repository read or wrote it, the save fails with `DraftConflictError` instead of overwriting.
 */
const PARTS = ["categories", "items", "events"] as const;
type Part = (typeof PARTS)[number];
const ORDER: Record<Part, "categoryOrder" | "itemOrder" | "eventOrder"> = { categories: "categoryOrder", items: "itemOrder", events: "eventOrder" };

/** Firestore allows 500 writes per transaction or batch; keep room for the map document. */
const WRITES_PER_COMMIT = 450;
const READ_ATTEMPTS = 3;

type Entry = { id: string } & Record<string, unknown>;
type Write = { ref: DocumentReference; data: DocumentData | null };
/** What this repository last read or wrote; `project` is null when unknown (full rewrite next time). */
type Known = { revision: number; project: MapProject | null };

export class FirebaseContentRepository implements ContentRepository {
  private readonly known = new Map<string, Known>();
  /** Saves run one after another; otherwise a slow save would look like a foreign change. */
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly firestore: Firestore, readonly zooId: ZooId) {}

  async get(projectId: string): Promise<MapProject | undefined> {
    try {
      return await this.read(projectId);
    } catch (error) {
      throw repositoryError(error, "Laden der Karte");
    }
  }

  async list(): Promise<MapProject[]> {
    try {
      const maps = await getDocs(collection(this.firestore, "zoos", this.zooId, "maps"));
      const projects = await Promise.all(maps.docs.map((entry) => this.read(String(entry.get("id") ?? decodeURIComponent(entry.id)))));
      return projects
        .filter((project): project is MapProject => project !== undefined)
        .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
    } catch (error) {
      throw repositoryError(error, "Laden der Karten");
    }
  }

  save(projectValue: MapProject): Promise<void> {
    const project = MapProjectSchema.parse(plain(projectValue));
    const run = this.queue.then(() => this.write(project));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async write(project: MapProject): Promise<void> {
    const known = this.known.get(project.id);
    const mapRef = this.mapRef(project.id);
    const writes = this.changes(mapRef, known?.project ?? null, project);
    const { categories, items, events, ...head } = project;
    const order = { categoryOrder: categories.map((entry) => entry.id), itemOrder: items.map((entry) => entry.id), eventOrder: events.map((entry) => entry.id) };
    const [first, ...rest] = chunks(writes, WRITES_PER_COMMIT);
    let revision: number;
    try {
      revision = await runTransaction(this.firestore, async (transaction) => {
        const current = await transaction.get(mapRef);
        const stored = current.exists() ? Number(current.get("draftRevision") ?? 0) : 0;
        if (stored !== (known?.revision ?? 0)) throw new DraftConflictError(project.id);
        for (const write of first ?? []) {
          if (write.data) transaction.set(write.ref, write.data);
          else transaction.delete(write.ref);
        }
        transaction.set(mapRef, { ...plain(head), ...order, draftRevision: stored + 1 });
        return stored + 1;
      });
    } catch (error) {
      if (error instanceof DraftConflictError) throw error;
      throw repositoryError(error, "Speichern der Karte");
    }
    // Very large first saves (imports) need more than one commit. The revision is already claimed,
    // so a failure here only leaves this window with an unknown state: the next save rewrites all.
    this.known.set(project.id, { revision, project: null });
    try {
      for (const chunk of rest) {
        const batch = writeBatch(this.firestore);
        for (const write of chunk) {
          if (write.data) batch.set(write.ref, write.data);
          else batch.delete(write.ref);
        }
        await batch.commit();
      }
    } catch (error) {
      throw repositoryError(error, "Speichern der Karte");
    }
    this.known.set(project.id, { revision, project });
  }

  async delete(projectId: string): Promise<void> {
    const mapRef = this.mapRef(projectId);
    try {
      const entries = await Promise.all(PARTS.map((part) => getDocs(collection(mapRef, part))));
      const refs = [mapRef, ...entries.flatMap((snapshot) => snapshot.docs.map((entry) => entry.ref))];
      for (const chunk of chunks(refs, WRITES_PER_COMMIT)) {
        const batch = writeBatch(this.firestore);
        for (const ref of chunk) batch.delete(ref);
        await batch.commit();
      }
      this.known.delete(projectId);
    } catch (error) {
      throw repositoryError(error, "Löschen der Karte");
    }
  }

  private mapRef(projectId: string) {
    return doc(this.firestore, "zoos", this.zooId, "maps", documentId(projectId));
  }

  /** Reads the map and its entries; retries if a save landed in between the reads. */
  private async read(projectId: string): Promise<MapProject | undefined> {
    const mapRef = this.mapRef(projectId);
    for (let attempt = 1; ; attempt++) {
      const map = await getDoc(mapRef);
      if (!map.exists()) {
        this.known.delete(projectId);
        return undefined;
      }
      const snapshots = await Promise.all(PARTS.map((part) => getDocs(collection(mapRef, part))));
      const after = await getDoc(mapRef);
      const revision = Number(map.get("draftRevision") ?? 0);
      if (Number(after.get("draftRevision") ?? 0) !== revision && attempt < READ_ATTEMPTS) continue;
      const data = map.data();
      const lists = Object.fromEntries(PARTS.map((part, index) => {
        const byId = new Map(snapshots[index].docs.map((entry) => [String(entry.get("id")), entry.data()]));
        const order = Array.isArray(data[ORDER[part]]) ? (data[ORDER[part]] as unknown[]).map(String) : [];
        return [part, order.flatMap((id) => (byId.has(id) ? [byId.get(id)] : []))];
      }));
      const { draftRevision: _revision, categoryOrder: _categories, itemOrder: _items, eventOrder: _events, ...head } = data;
      void _revision; void _categories; void _items; void _events;
      const project = MapProjectSchema.parse({ ...head, ...lists });
      this.known.set(project.id, { revision, project });
      return project;
    }
  }

  /** Entry documents to write or delete, compared with the last known state. */
  private changes(mapRef: DocumentReference, previous: MapProject | null, next: MapProject): Write[] {
    const writes: Write[] = [];
    for (const part of PARTS) {
      const before = new Map((previous?.[part] ?? []).map((entry) => [entry.id, JSON.stringify(entry)]));
      const after = next[part] as Entry[];
      for (const entry of after) {
        const json = JSON.stringify(entry);
        if (before.get(entry.id) !== json) writes.push({ ref: doc(mapRef, part, documentId(entry.id)), data: JSON.parse(json) });
      }
      const remaining = new Set(after.map((entry) => entry.id));
      for (const id of before.keys()) {
        if (!remaining.has(id)) writes.push({ ref: doc(mapRef, part, documentId(id)), data: null });
      }
    }
    return writes;
  }
}

function chunks<T>(values: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < values.length; index += size) result.push(values.slice(index, index + size));
  return result;
}
