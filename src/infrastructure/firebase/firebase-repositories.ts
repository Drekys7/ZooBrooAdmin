import type { Firestore } from "firebase/firestore";
import type { FirebaseStorage } from "firebase/storage";
import { parseZooId, type PublishRepository, type ZooId, type ZooRepositories, type ZooRepositoryFactory } from "../../application";
import { FirebaseAssetRepository } from "./firebase-asset-repository";
import { FirebaseContentRepository } from "./firebase-content-repository";

/**
 * Draft content and media of every zoo in Firestore and Storage. Publishing goes through the given
 * repository: in the editor `FirebasePublishRepository` (Cloud Function `publishMap`), which needs the
 * zoo's content repository to know the draft revision this window saved.
 */
export function createFirebaseRepositoryFactory(
  firestore: Firestore,
  storage: FirebaseStorage,
  publishRepository: (zooId: ZooId, content: FirebaseContentRepository) => PublishRepository,
): ZooRepositoryFactory {
  const zoos = new Map<ZooId, ZooRepositories>();
  return {
    forZoo(zooIdValue) {
      const zooId = parseZooId(zooIdValue);
      let zoo = zoos.get(zooId);
      if (!zoo) {
        const contentRepository = new FirebaseContentRepository(firestore, zooId);
        zoo = {
          zooId,
          contentRepository,
          assetRepository: new FirebaseAssetRepository(firestore, storage, zooId),
          publishRepository: publishRepository(zooId, contentRepository),
        };
        zoos.set(zooId, zoo);
      }
      return zoo;
    },
  };
}
