import type { AssetRepository, ContentRepository, PublishRepository } from "../application";
import { LocalAssetRepository } from "./local-asset-repository";
import { LocalContentRepository } from "./local-content-repository";
import { ZooMapLocalDatabase } from "./local-database";
import { LocalPublishRepository } from "./local-publish-repository";
import { resetTestRelease } from './test-release-reset';

export type ApplicationContainer = {
  contentRepository: ContentRepository;
  assetRepository: AssetRepository;
  publishRepository: PublishRepository;
  /** Brings the local database to the current test release. Must run before reading projects. */
  prepareLocalData(): Promise<void>;
  close(): void;
};

export function createLocalApplication(databaseName?: string): ApplicationContainer {
  const database = new ZooMapLocalDatabase(databaseName);
  return {
    contentRepository: new LocalContentRepository(database),
    assetRepository: new LocalAssetRepository(database),
    publishRepository: new LocalPublishRepository(database),
    prepareLocalData: () => resetTestRelease(database),
    close: () => database.close(),
  };
}

export const createApplicationContainer = createLocalApplication;
