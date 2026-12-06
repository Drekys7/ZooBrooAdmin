import { PublishedZooMapSchema, type PublishedZooMap } from "../public-contract";
import type { MapProject } from "../domain";
import {
  buildPublishedSnapshot,
  defaultAssetUrlResolver,
  publicationSummary,
  type AssetUrlResolver,
  type PublicationSummary,
  type PublishDraftOptions,
  type PublishRepository,
  type ZooId,
} from "../application";
import { ZooMapLocalDatabase, type PublishedRow } from "./local-database";

const recordId = (projectId: string, version: number) => `${projectId}:${version}`;

/**
 * Publications in the browser (local mode). The database belongs to exactly this zoo (one IndexedDB
 * database per zoo). The snapshot is built here from the project the editor hands over.
 */
export class LocalPublishRepository implements PublishRepository {
  constructor(
    private readonly database: ZooMapLocalDatabase,
    readonly zooId: ZooId,
    private readonly resolveAssetUrl: AssetUrlResolver = defaultAssetUrlResolver,
  ) {}

  async publishDraft(project: MapProject, options: PublishDraftOptions = {}): Promise<PublicationSummary> {
    const latest = await this.getLatest(project.id);
    const snapshot = buildPublishedSnapshot(project, (latest?.version ?? 0) + 1, options.publishedAt, this.resolveAssetUrl);
    await this.store(snapshot);
    return publicationSummary(snapshot);
  }

  /** Stores a finished snapshot; an existing version is never replaced. */
  async store(snapshotValue: PublishedZooMap): Promise<void> {
    const snapshot = PublishedZooMapSchema.parse(structuredClone(snapshotValue));
    const row: PublishedRow = { ...snapshot, id: recordId(snapshot.projectId, snapshot.version) };
    try {
      await this.database.published.add(row);
    } catch (error) {
      const existing = await this.getVersion(snapshot.projectId, snapshot.version);
      if (existing) throw new Error(`Published version already exists: ${snapshot.projectId}@${snapshot.version}`, { cause: error });
      throw error;
    }
  }

  async getLatest(projectId: string): Promise<PublicationSummary | undefined> {
    return (await this.list(projectId))[0];
  }

  async getVersion(projectId: string, version: number): Promise<PublishedZooMap | undefined> {
    const row = await this.database.published.get(recordId(projectId, version));
    return row ? this.snapshot(row) : undefined;
  }

  async list(projectId: string): Promise<PublicationSummary[]> {
    const rows = await this.database.published.where("projectId").equals(projectId).toArray();
    return rows.sort((left, right) => right.version - left.version).map(publicationSummary);
  }

  private snapshot(row: PublishedRow): PublishedZooMap {
    const { id: _id, ...snapshot } = row;
    return PublishedZooMapSchema.parse(snapshot);
  }
}
