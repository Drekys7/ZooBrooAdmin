import { parseZooId, type AuthService, type MembershipRepository, type ZooAdminService, type ZooId, type ZooRepositories, type ZooRepositoryFactory } from "../application";
import { LocalAssetRepository } from "./local-asset-repository";
import { LocalContentRepository } from "./local-content-repository";
import { ZooMapLocalDatabase } from "./local-database";
import { LocalPublishRepository } from "./local-publish-repository";
import { resetTestRelease } from './test-release-reset';

/** The single zoo of the local backend until accounts and zoo selection exist. */
export const LOCAL_ZOO_ID: ZooId = "local";
const DEFAULT_DATABASE_NAME = "zooweb-map-admin";

export type ApplicationContainer = ZooRepositoryFactory & {
  /** Brings the local zoo's database to the current test release. Must run before reading projects. */
  prepareLocalData(): Promise<void>;
  close(): void;
};

/**
 * Local backend: one IndexedDB database per zoo, so zoos are isolated by construction.
 * `LOCAL_ZOO_ID` keeps the existing database name, so data already in browsers stays available.
 */
export function createLocalApplication(databaseName = DEFAULT_DATABASE_NAME): ApplicationContainer {
  const zoos = new Map<ZooId, { database: ZooMapLocalDatabase; repositories: ZooRepositories }>();
  const open = (zooIdValue: string) => {
    const zooId = parseZooId(zooIdValue);
    let zoo = zoos.get(zooId);
    if (!zoo) {
      const database = new ZooMapLocalDatabase(zooId === LOCAL_ZOO_ID ? databaseName : `${databaseName}--zoo-${zooId}`);
      zoo = {
        database,
        repositories: {
          zooId,
          contentRepository: new LocalContentRepository(database, zooId),
          assetRepository: new LocalAssetRepository(database, zooId),
          publishRepository: new LocalPublishRepository(database, zooId, (assetId) => `assets/${assetId}`),
        },
      };
      zoos.set(zooId, zoo);
    }
    return zoo;
  };
  return {
    forZoo: (zooId) => open(zooId).repositories,
    prepareLocalData: () => resetTestRelease(open(LOCAL_ZOO_ID).database),
    close: () => {
      for (const { database } of zoos.values()) database.close();
      zoos.clear();
    },
  };
}

/** Repositories of one local zoo plus `close()`; convenient for tests and tools. */
export function createLocalZoo(databaseName?: string, zooId: string = LOCAL_ZOO_ID): ZooRepositories & { close(): void } {
  const application = createLocalApplication(databaseName);
  return { ...application.forZoo(zooId), close: () => application.close() };
}

export const createApplicationContainer = createLocalApplication;

type Env = Record<string, string | boolean | undefined>;

/**
 * `local` (default): no sign-in, one local zoo, publications in the browser. `firebase`: sign-in,
 * zoo selection, the draft (content and media) in Firebase and publishing by the Cloud Function
 * `publishMap` (`VITE_BACKEND=firebase`, see `.env.example`).
 */
export type BackendMode = "local" | "firebase";

export function backendMode(env: Env = import.meta.env): BackendMode {
  return env.VITE_BACKEND === "firebase" ? "firebase" : "local";
}

export type SessionServices = {
  auth: AuthService;
  memberships: MembershipRepository;
  admin: ZooAdminService;
  /** Repositories of the zoos the signed-in user may open. */
  repositories: ZooRepositoryFactory;
};

/** Loads the Firebase SDK only when it is needed, so the local mode does not ship it. */
export async function createSessionServices(env: Env = import.meta.env): Promise<SessionServices> {
  const [{ readFirebaseSettings }, { createFirebaseSession }] = await Promise.all([
    import("./firebase/firebase-settings"),
    import("./firebase/firebase-session"),
  ]);
  return createFirebaseSession(readFirebaseSettings(env));
}
