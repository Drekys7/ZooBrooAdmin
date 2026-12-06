import type { Firestore } from "firebase/firestore";
import type { FirebaseStorage } from "firebase/storage";
import { parseZooId, type PublishRepository, type ZooId, type ZooRepositories, type ZooRepositoryFactory } from "../../application";
import { FirebaseAssetRepository } from "./firebase-asset-repository";
import { FirebaseContentRepository } from "./firebase-content-repository";

/**
 * Draft content and media of every zoo in Firestore and Storage. Publications stay with the given
 * repository until the server-side publish function exists (step 6 of the Firebase plan).
 */
export function createFirebaseRepositoryFactory(
  firestore: Firestore,
  storage: FirebaseStorage,
  publishRepository: (zooId: ZooId) => PublishRepository,
): ZooRepositoryFactory {
  const zoos = new Map<ZooId, ZooRepositories>();
  return {
    forZoo(zooIdValue) {
      const zooId = parseZooId(zooIdValue);
      let zoo = zoos.get(zooId);
      if (!zoo) {
        zoo = {
          zooId,
          contentRepository: new FirebaseContentRepository(firestore, zooId),
          assetRepository: new FirebaseAssetRepository(firestore, storage, zooId),
          publishRepository: publishRepository(zooId),
        };
        zoos.set(zooId, zoo);
      }
      return zoo;
    },
  };
}
