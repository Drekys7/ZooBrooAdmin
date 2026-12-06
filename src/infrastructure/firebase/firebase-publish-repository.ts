import { collection, doc, getDoc, getDocs, query, where, type Firestore } from "firebase/firestore";
import { httpsCallable, type Functions } from "firebase/functions";
import { getBytes, ref, type FirebaseStorage } from "firebase/storage";
import type { MapProject } from "../../domain";
import { PublishedZooMapSchema, type PublishedZooMap } from "../../public-contract";
import {
  DraftConflictError,
  type PublicationSummary,
  type PublishMapInput,
  type PublishMapResult,
  type PublishRepository,
  type ZooId,
} from "../../application";
import type { FirebaseContentRepository } from "./firebase-content-repository";
import { functionsError, repositoryError } from "./firestore-paths";

/**
 * Publishing with Firebase: the Cloud Function `publishMap` builds the snapshot from the stored draft,
 * copies the media, cuts the map tiles and moves the public pointer. The editor only reads the
 * publication records (`zoos/{zooId}/publications/{version}`).
 */
export class FirebasePublishRepository implements PublishRepository {
  constructor(
    private readonly firestore: Firestore,
    private readonly storage: FirebaseStorage,
    private readonly functions: Functions,
    readonly zooId: ZooId,
    private readonly content: FirebaseContentRepository,
  ) {}

  async publishDraft(project: MapProject): Promise<PublicationSummary> {
    const expectedDraftRevision = await this.content.savedRevision(project.id);
    if (!expectedDraftRevision) throw new Error("Die Karte ist noch nicht gespeichert. Bitte kurz warten und erneut veröffentlichen.");
    try {
      const { data } = await httpsCallable<PublishMapInput, PublishMapResult>(this.functions, "publishMap", { timeout: 540_000 })({
        zooId: this.zooId, projectId: project.id, expectedDraftRevision,
      });
      return { projectId: data.projectId, version: data.version, publishedAt: data.publishedAt };
    } catch (error) {
      const failure = functionsError(error);
      if ((failure.cause as { code?: string } | undefined)?.code === "functions/aborted") throw new DraftConflictError(project.id);
      throw failure;
    }
  }

  async getLatest(projectId: string): Promise<PublicationSummary | undefined> {
    return (await this.list(projectId))[0];
  }

  async getVersion(projectId: string, version: number): Promise<PublishedZooMap | undefined> {
    try {
      const record = await getDoc(doc(this.firestore, "zoos", this.zooId, "publications", String(version)));
      if (!record.exists() || record.get("projectId") !== projectId) return undefined;
      const bytes = await getBytes(ref(this.storage, String(record.get("contractPath"))));
      return PublishedZooMapSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
    } catch (error) {
      throw repositoryError(error, "Laden einer Veröffentlichung");
    }
  }

  async list(projectId: string): Promise<PublicationSummary[]> {
    try {
      const records = await getDocs(query(collection(this.firestore, "zoos", this.zooId, "publications"), where("projectId", "==", projectId)));
      return records.docs
        .map((record) => ({ projectId, version: Number(record.get("version")), publishedAt: String(record.get("publishedAt")) }))
        .sort((left, right) => right.version - left.version);
    } catch (error) {
      throw repositoryError(error, "Laden der Veröffentlichungen");
    }
  }
}
