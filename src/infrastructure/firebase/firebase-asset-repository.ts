import { collection, deleteDoc, doc, getDoc, getDocs, runTransaction, type Firestore } from "firebase/firestore";
import { deleteObject, getBytes, ref, uploadBytes, type FirebaseStorage } from "firebase/storage";
import { AssetSchema, createId, type Asset } from "../../domain";
import type { AssetRepository, SaveAssetInput, StoredAsset, ZooId } from "../../application";
import { documentId, repositoryError } from "./firestore-paths";

/**
 * Media of a zoo's draft:
 *
 *   zoos/{zooId}/assets/{assetId}                               metadata + storagePath (Firestore)
 *   zoos/{zooId}/draft-assets/{assetId}/{upload}-{fileName}     the file (Storage)
 *
 * Storage rules accept images up to 50 MB and WOFF2/TTF fonts up to 2 MB; anything else is refused
 * there, not only in the editor. Each upload gets its own path segment, so a concurrent second upload
 * with the same asset id can never replace the bytes of the asset that won.
 */
export class FirebaseAssetRepository implements AssetRepository {
  constructor(private readonly firestore: Firestore, private readonly storage: FirebaseStorage, readonly zooId: ZooId) {}

  async put(input: SaveAssetInput): Promise<Asset> {
    const asset = AssetSchema.parse({
      id: input.id ?? createId(),
      name: input.name,
      mimeType: input.mimeType || input.blob.type || "application/octet-stream",
      size: input.blob.size,
      kind: input.kind,
      width: input.width ?? null,
      height: input.height ?? null,
      createdAt: new Date().toISOString(),
    });
    const metadataRef = this.metadataRef(asset.id);
    if ((await getDoc(metadataRef).catch((error) => { throw repositoryError(error, "Hochladen"); })).exists()) {
      throw new Error(`Asset already exists: ${asset.id}`);
    }
    const storagePath = `zoos/${this.zooId}/draft-assets/${documentId(asset.id)}/${createId().slice(0, 8)}-${safeFileName(asset.name)}`;
    const fileRef = ref(this.storage, storagePath);
    try {
      await uploadBytes(fileRef, new Uint8Array(await input.blob.arrayBuffer()), { contentType: asset.mimeType });
    } catch (error) {
      throw repositoryError(error, `Hochladen von „${asset.name}“`);
    }
    try {
      await runTransaction(this.firestore, async (transaction) => {
        if ((await transaction.get(metadataRef)).exists()) throw new Error(`Asset already exists: ${asset.id}`);
        transaction.set(metadataRef, { ...asset, storagePath });
      });
    } catch (error) {
      await deleteObject(fileRef).catch(() => undefined);
      throw repositoryError(error, `Hochladen von „${asset.name}“`);
    }
    return asset;
  }

  async get(assetId: string): Promise<StoredAsset | undefined> {
    try {
      const metadata = await getDoc(this.metadataRef(assetId));
      if (!metadata.exists()) return undefined;
      const asset = AssetSchema.parse(metadata.data());
      const bytes = await getBytes(ref(this.storage, String(metadata.get("storagePath"))));
      return { asset, blob: new Blob([bytes], { type: asset.mimeType }) };
    } catch (error) {
      throw repositoryError(error, "Laden einer Datei");
    }
  }

  async list(): Promise<Asset[]> {
    try {
      const snapshot = await getDocs(collection(this.firestore, "zoos", this.zooId, "assets"));
      return snapshot.docs
        .map((entry) => AssetSchema.parse(entry.data()))
        .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    } catch (error) {
      throw repositoryError(error, "Laden der Medien");
    }
  }

  async delete(assetId: string): Promise<void> {
    try {
      const metadataRef = this.metadataRef(assetId);
      const metadata = await getDoc(metadataRef);
      if (!metadata.exists()) return;
      await deleteDoc(metadataRef);
      await deleteObject(ref(this.storage, String(metadata.get("storagePath")))).catch((error) => {
        // The file is already gone; the metadata was the part that mattered.
        if (!(error instanceof Error && "code" in error && error.code === "storage/object-not-found")) throw error;
      });
    } catch (error) {
      throw repositoryError(error, "Löschen einer Datei");
    }
  }

  private metadataRef(assetId: string) {
    return doc(this.firestore, "zoos", this.zooId, "assets", documentId(assetId));
  }
}

/** Keeps the original name readable in the Storage console without path or control characters. */
function safeFileName(name: string): string {
  const cleaned = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^\w.-]+/g, "_").replace(/^[._]+/, "").slice(-80);
  return cleaned || "datei";
}
