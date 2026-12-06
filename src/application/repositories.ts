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

export interface PublishRepository {
  readonly zooId: ZooId;
  publish(snapshot: PublishedZooMap): Promise<void>;
  getLatest(projectId: string): Promise<PublishedZooMap | undefined>;
  getVersion(projectId: string, version: number): Promise<PublishedZooMap | undefined>;
  list(projectId: string): Promise<PublishedZooMap[]>;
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
