import { MapProjectSchema, type MapProject } from "../../domain";

/**
 * Layout of a draft in Firestore, shared by the editor (web SDK) and the Cloud Functions (Admin SDK).
 * No Firebase imports here, so both sides can use it.
 *
 *   zoos/{zooId}/maps/{projectId}               project fields, entry order, draftRevision
 *   zoos/{zooId}/maps/{projectId}/categories/{id}
 *   zoos/{zooId}/maps/{projectId}/items/{id}
 *   zoos/{zooId}/maps/{projectId}/events/{id}
 */
export const DRAFT_PARTS = ["categories", "items", "events"] as const;
export type DraftPart = (typeof DRAFT_PARTS)[number];
export const ORDER_FIELD: Record<DraftPart, "categoryOrder" | "itemOrder" | "eventOrder"> = { categories: "categoryOrder", items: "itemOrder", events: "eventOrder" };

/**
 * Entity ids are free strings in the domain model. Firestore document ids and Storage paths must not
 * contain "/", so they are URI-encoded; the real id stays inside the stored data.
 */
export function documentId(id: string): string {
  const encoded = encodeURIComponent(id);
  if (!encoded || encoded === "." || encoded === ".." || /^__.*__$/.test(encoded)) {
    throw new Error(`Diese ID kann in Firebase nicht gespeichert werden: ${id}`);
  }
  return encoded;
}

export const draftRevisionOf = (map: Record<string, unknown>) => Number(map.draftRevision ?? 0);

/**
 * Builds the project from the map document and its entry documents. Only entries listed in the order
 * of the map document count, so leftovers of an interrupted save never reappear.
 */
export function assembleDraft(map: Record<string, unknown>, entries: Record<DraftPart, Record<string, unknown>[]>): MapProject {
  const lists = Object.fromEntries(DRAFT_PARTS.map((part) => {
    const byId = new Map(entries[part].map((entry) => [String(entry.id), entry]));
    const order = Array.isArray(map[ORDER_FIELD[part]]) ? (map[ORDER_FIELD[part]] as unknown[]).map(String) : [];
    return [part, order.flatMap((id) => (byId.has(id) ? [byId.get(id)] : []))];
  }));
  const { draftRevision: _revision, categoryOrder: _categories, itemOrder: _items, eventOrder: _events, ...head } = map;
  void _revision; void _categories; void _items; void _events;
  return MapProjectSchema.parse({ ...head, ...lists });
}
