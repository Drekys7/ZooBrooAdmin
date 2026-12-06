import type { Asset, AssetKind, MapProject } from "../domain";
import type { PublishedZooMap } from "../public-contract";
import type { ZooId } from "./zoo-id";

/**
 * Every repository belongs to exactly one zoo (tenant). Its methods never see or change data of
 * another zoo, so callers cannot forget the tenant: they get repositories only via `forZoo(zooId)`.
 */
export interface ContentRepository {
  readonly zooId: ZooId;
  get(projectId: string): Promise<MapProject | undefined>;
  list(): Promise<MapProject[]>;
  save(project: MapProject): Promise<void>;
  delete(projectId: string): Promise<void>;
}

/**
 * The draft was changed elsewhere (another tab or another person) since it was loaded. Saving would
 * overwrite that change, so the backend refuses; the editor has to reload the draft.
 */
export class DraftConflictError extends Error {
  constructor(projectId: string) {
    super(`Die Karte „${projectId}“ wurde inzwischen an anderer Stelle geändert. Bitte die Seite neu laden; ungespeicherte Änderungen dieses Fensters gehen dabei verloren.`);
    this.name = "DraftConflictError";
  }
}

export type SaveAssetInput = {
  id?: string;
  blob: Blob;
  name: string;
  mimeType?: string;
  kind: AssetKind;
  width?: number | null;
  height?: number | null;
};

export type StoredAsset = {
  asset: Asset;
  blob: Blob;
};

export interface AssetRepository {
  readonly zooId: ZooId;
  put(input: SaveAssetInput): Promise<Asset>;
  get(assetId: string): Promise<StoredAsset | undefined>;
  list(): Promise<Asset[]>;
  delete(assetId: string): Promise<void>;
}

/** What the editor needs to know about a published version, without loading the whole snapshot. */
export type PublicationSummary = { projectId: string; version: number; publishedAt: string };

export type PublishDraftOptions = { publishedAt?: string };

export interface PublishRepository {
  readonly zooId: ZooId;
  /**
   * Publishes the saved draft of the project as the next version of the zoo. Versions are immutable.
   * Locally the snapshot is built here; with Firebase a server function builds it from the stored
   * draft and refuses if the draft changed since this window saved it (`DraftConflictError`).
   * Callers must save pending changes first.
   */
  publishDraft(project: MapProject, options?: PublishDraftOptions): Promise<PublicationSummary>;
  getLatest(projectId: string): Promise<PublicationSummary | undefined>;
  getVersion(projectId: string, version: number): Promise<PublishedZooMap | undefined>;
  /** Newest first. */
  list(projectId: string): Promise<PublicationSummary[]>;
}

/** All repositories of one zoo. */
export interface ZooRepositories {
  readonly zooId: ZooId;
  readonly contentRepository: ContentRepository;
  readonly assetRepository: AssetRepository;
  readonly publishRepository: PublishRepository;
}

/** Opens the repositories of a zoo. Rejects ids that do not match `ZooIdSchema`. */
export interface ZooRepositoryFactory {
  forZoo(zooId: string): ZooRepositories;
}
