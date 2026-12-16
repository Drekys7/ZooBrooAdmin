import { z } from "zod";
import {
  CategoryTypeSchema,
  LocaleCodeSchema,
  MarkerOverridesSchema,
  TextSourceSchema,
  MarkerStyleSchema,
  PhotoCreditSchema,
  type Asset,
  type AssetKind,
  type MapCategory,
  type MapFact,
  type MapItem,
  type MapProject,
} from "../domain";
import { DEFAULT_ZONES, EditorZoneSchema, ZoneAppearanceOverrideSchema, ZoneCategorySchema, ZoneImageHeightSchema, type Zone, type ZoneCategory, type ZoneSettings } from "../domain/zones";
import { createCategory, createItem, deleteCategory, deleteItem, setBackground, updateCategory, updateItem, updateMapSettings } from "./commands";

/**
 * Content pack: a JSON file that fills or changes a zoo's draft in one step, written by people or
 * AI tools. Entries are matched by `key` (the entity id), so applying a pack again updates instead
 * of duplicating. Only fields present in the pack change; `remove` deletes explicitly.
 *
 * Positions are pixels of a reference image (`reference`, else the pack's or the draft's background)
 * or normalized `{ normalized: { x, y } }` (0…1). Files are paths relative to the pack, or
 * `asset:<id>` for media that already exist in the zoo.
 */
export const CONTENT_PACK_FORMAT = "zoobroo-content-pack";

const KeySchema = z.string().trim().min(1).max(120);
const FileRefSchema = z.string().trim().min(1);
const ColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);
const PositionSchema = z.union([
  z.object({ x: z.number().finite(), y: z.number().finite() }).strict(),
  z.object({ normalized: z.object({ x: z.number().finite().min(0).max(1), y: z.number().finite().min(0).max(1) }).strict() }).strict(),
]);

const PackFactSchema = z.object({
  key: KeySchema.optional(),
  label: z.string().trim().min(1),
  value: z.string(),
  icon: FileRefSchema.nullable().optional(),
  translations: z.record(LocaleCodeSchema, z.object({ label: z.string(), value: z.string() }).partial().strict()).optional(),
}).strict();

const PackCategorySchema = z.object({
  key: KeySchema,
  name: z.string().trim().min(1).optional(),
  type: CategoryTypeSchema.optional(),
  color: z.string().trim().min(1).optional(),
  icon: FileRefSchema.nullable().optional(),
  markerStyle: MarkerStyleSchema.optional(),
  iconScale: z.number().finite().min(0.5).max(2).optional(),
  iconContentScale: z.number().finite().min(0.5).max(1.5).optional(),
  iconBackgroundColor: ColorSchema.optional(),
  colorizeIcon: z.boolean().optional(),
  outlineEnabled: z.boolean().optional(),
  outlineWidth: z.number().finite().min(0.5).max(10).optional(),
  outlineColor: ColorSchema.optional(),
  shadowEnabled: z.boolean().optional(),
  shadowBlur: z.number().finite().min(0).max(30).optional(),
  shadowOpacity: z.number().finite().min(0).max(100).optional(),
  shadowColor: ColorSchema.optional(),
  /** null removes an own zoom (points follow the zone switch again). */
  showAtZoom: z.number().finite().min(0.1).max(4).nullable().optional(),
  /** Colour of the symbol in the visitors' category filter bar; null = as on the markers. */
  chipIconColor: ColorSchema.nullable().optional(),
  /** Size of that symbol relative to the default (1). */
  chipIconScale: z.number().finite().min(0.5).max(2).optional(),
  visible: z.boolean().optional(),
  sortOrder: z.number().int().nonnegative().optional(),
  translations: z.record(LocaleCodeSchema, z.object({ name: z.string() }).partial().strict()).optional(),
}).strict();

const PackItemSchema = z.object({
  key: KeySchema,
  category: KeySchema.optional(),
  title: z.string().trim().min(1).optional(),
  subtitle: z.string().optional(),
  description: z.string().optional(),
  position: PositionSchema.optional(),
  icon: FileRefSchema.nullable().optional(),
  /** Replaces the photo gallery; the first image is the cover. */
  images: z.array(FileRefSchema).optional(),
  /** Crop of the cover photo in the small card: -1 left edge, 0 centre (default), 1 right edge; null = centre. */
  coverFocusX: z.number().finite().min(-1).max(1).nullable().optional(),
  /**
   * Photo credits (author, source, licence, changes) per image of `images` (same file reference).
   * Shown under the photo on the visitor map; needed for CC BY / CC BY-SA photos.
   */
  imageCredits: z.record(FileRefSchema, PhotoCreditSchema.strict()).optional(),
  /** Replaces all facts of the point. */
  facts: z.array(PackFactSchema).optional(),
  visible: z.boolean().optional(),
  markerOverrides: MarkerOverridesSchema.nullable().optional(),
  translations: z.record(LocaleCodeSchema, z.object({ title: z.string(), subtitle: z.string(), description: z.string() }).partial().strict()).optional(),
  /** Admin only, not published: origin of the texts ("zoo-website", "zoobroo", "zoo"); null removes it. */
  textSource: TextSourceSchema.nullable().optional(),
}).strict();

const ZoomSchema = z.number().finite().min(0.1).max(4);
/** Colours and font size of zone labels; replaces the whole earlier change, null removes it. */
const PackZoneAppearanceSchema = ZoneAppearanceOverrideSchema.strict().nullable().optional();

const PackZoneCategorySchema = z.object({
  key: KeySchema,
  name: z.string().trim().min(1).max(80).optional(),
  visible: z.boolean().optional(),
  /** Zoom (1 = whole map) up to which the zones of this category are shown; null = shared switch. */
  hideAtZoom: ZoomSchema.nullable().optional(),
  appearance: PackZoneAppearanceSchema,
}).strict();

const PackZoneSchema = z.object({
  key: KeySchema,
  title: z.string().trim().min(1).max(160).optional(),
  /** Zone category key; null takes the zone out of its category. */
  category: KeySchema.nullable().optional(),
  position: PositionSchema.optional(),
  visible: z.boolean().optional(),
  appearance: PackZoneAppearanceSchema,
  /** The zoo's lettering as a picture instead of the text label; null goes back to text. */
  image: FileRefSchema.nullable().optional(),
  /** Height of the picture on screen in pixels. */
  imageHeight: ZoneImageHeightSchema.optional(),
  translations: z.record(LocaleCodeSchema, z.object({ title: z.string().max(160) }).strict()).optional(),
}).strict();

export const ContentPackSchema = z.object({
  format: z.literal(CONTENT_PACK_FORMAT),
  version: z.literal(1),
  /** Size of the image the pixel positions refer to. */
  reference: z.object({ width: z.number().positive(), height: z.number().positive() }).strict().optional(),
  background: z.object({ file: FileRefSchema }).strict().optional(),
  categories: z.array(PackCategorySchema).optional(),
  items: z.array(PackItemSchema).optional(),
  /** Area labels: shared switch, categories, zones. */
  zoneSettings: z.object({ enabled: z.boolean().optional(), threshold: ZoomSchema.optional(), hideOverlapping: z.boolean().optional() }).strict().optional(),
  zoneCategories: z.array(PackZoneCategorySchema).optional(),
  zones: z.array(PackZoneSchema).optional(),
  remove: z.object({
    items: z.array(KeySchema).optional(),
    categories: z.array(KeySchema).optional(),
    zones: z.array(KeySchema).optional(),
    zoneCategories: z.array(KeySchema).optional(),
  }).strict().optional(),
}).strict().superRefine((pack, context) => {
  for (const [name, entries] of [["categories", pack.categories], ["items", pack.items], ["zoneCategories", pack.zoneCategories], ["zones", pack.zones]] as const) {
    const seen = new Set<string>();
    for (const [index, entry] of (entries ?? []).entries()) {
      if (seen.has(entry.key)) context.addIssue({ code: z.ZodIssueCode.custom, message: `Doppelter key „${entry.key}“`, path: [name, index, "key"] });
      seen.add(entry.key);
    }
  }
});

export type ContentPack = z.infer<typeof ContentPackSchema>;
export type ContentPackFileUse = { ref: string; kind: AssetKind };

/** Every file the pack refers to, with the kind it is used as; `asset:` references excluded. */
export function contentPackFiles(pack: ContentPack): ContentPackFileUse[] {
  const uses = new Map<string, AssetKind>();
  const add = (ref: string | null | undefined, kind: AssetKind) => {
    if (ref && !ref.startsWith("asset:") && !uses.has(ref)) uses.set(ref, kind);
  };
  add(pack.background?.file, "background");
  for (const category of pack.categories ?? []) add(category.icon, "icon");
  for (const item of pack.items ?? []) {
    add(item.icon, "icon");
    for (const image of item.images ?? []) add(image, "image");
    for (const fact of item.facts ?? []) add(fact.icon, "icon");
  }
  for (const zone of pack.zones ?? []) add(zone.image, "image");
  return [...uses].map(([ref, kind]) => ({ ref, kind }));
}

export type ContentPackChange = {
  entity: "background" | "category" | "item" | "zoneSettings" | "zoneCategory" | "zone";
  key: string;
  action: "create" | "update" | "unchanged" | "remove";
  /** Changed fields of an update. */
  fields?: string[];
};

export type ApplyContentPackOptions = {
  /** Asset id for a file reference (after upload); `asset:<id>` references are checked against `assets`. */
  fileAssetId: (ref: string) => string;
  /** Existing media of the zoo, to check `asset:` references. */
  assets: readonly Pick<Asset, "id" | "kind">[];
  /** Size of the new background image, when the pack sets one. */
  backgroundSize?: { width: number; height: number };
  now?: string;
};

export type ContentPackResult = { project: MapProject; changes: ContentPackChange[] };

/**
 * Applies a pack to a draft as pure commands (validated like editor changes). Throws with the key
 * of the entry when something does not fit; nothing is half applied because the result is a new
 * project value that the caller saves as one draft revision.
 */
export function applyContentPack(projectValue: MapProject, packValue: unknown, options: ApplyContentPackOptions): ContentPackResult {
  const pack = ContentPackSchema.parse(packValue);
  const now = options.now ?? new Date().toISOString();
  const changes: ContentPackChange[] = [];
  const knownAssets = new Set(options.assets.map((asset) => asset.id));
  const assetId = (ref: string) => {
    if (!ref.startsWith("asset:")) return options.fileAssetId(ref);
    const id = ref.slice("asset:".length);
    if (!knownAssets.has(id)) throw new Error(`Unbekannte Datei „${ref}“: dieses Asset gibt es im Zoo nicht.`);
    return id;
  };
  const optionalAsset = (ref: string | null | undefined) => ref === undefined ? undefined : ref === null ? null : assetId(ref);
  let project = projectValue;

  if (pack.background) {
    if (!options.backgroundSize) throw new Error("Für die Hintergrundkarte fehlt die Bildgröße.");
    const id = assetId(pack.background.file);
    const before = [project.backgroundAssetId, project.backgroundWidth, project.backgroundHeight].join("|");
    project = setBackground(project, { assetId: id, ...options.backgroundSize, now });
    const after = [project.backgroundAssetId, project.backgroundWidth, project.backgroundHeight].join("|");
    changes.push({ entity: "background", key: pack.background.file, action: before === after ? "unchanged" : "update" });
  }

  const reference = pack.reference ?? (project.backgroundWidth && project.backgroundHeight ? { width: project.backgroundWidth, height: project.backgroundHeight } : undefined);
  const toNormalized = (key: string, position: z.infer<typeof PositionSchema>, what = "Punkt") => {
    if ("normalized" in position) return position.normalized;
    if (!reference) throw new Error(`${what} „${key}“: Pixelposition ohne Bezugsgröße. Bitte „reference“ angeben oder zuerst eine Hintergrundkarte setzen.`);
    const normalized = { x: position.x / reference.width, y: position.y / reference.height };
    if (normalized.x < 0 || normalized.x > 1 || normalized.y < 0 || normalized.y > 1) {
      throw new Error(`${what} „${key}“: Position ${position.x}, ${position.y} liegt außerhalb der Bezugsgröße ${reference.width} × ${reference.height}.`);
    }
    return normalized;
  };

  for (const key of pack.remove?.items ?? []) {
    if (!project.items.some((item) => item.id === key)) throw new Error(`Zu löschender Punkt „${key}“ existiert nicht.`);
    project = deleteItem(project, { itemId: key, now });
    changes.push({ entity: "item", key, action: "remove" });
  }
  for (const key of pack.remove?.categories ?? []) {
    if (!project.categories.some((category) => category.id === key)) throw new Error(`Zu löschende Kategorie „${key}“ existiert nicht.`);
    if (project.items.some((item) => item.categoryId === key)) throw new Error(`Kategorie „${key}“ enthält noch Punkte; diese zuerst löschen oder verschieben.`);
    project = deleteCategory(project, { categoryId: key, deleteItems: false, now });
    changes.push({ entity: "category", key, action: "remove" });
  }

  for (const entry of pack.categories ?? []) {
    const { key, icon, translations, name, showAtZoom, chipIconColor, ...style } = entry;
    const existing = project.categories.find((category) => category.id === key);
    const fail = (error: unknown): never => { throw new Error(`Kategorie „${key}“: ${message(error)}`); };
    const patch: Partial<MapCategory> = { ...style };
    const iconId = optionalAsset(icon);
    if (iconId !== undefined) patch.defaultIconAssetId = iconId;
    if (showAtZoom !== undefined) patch.showAtZoom = showAtZoom ?? undefined;
    if (chipIconColor !== undefined) patch.chipIconColor = chipIconColor ?? undefined;
    if (name !== undefined) patch.name = name;
    if (name !== undefined || translations) {
      patch.translations = mergeTranslations(existing?.translations, translations, project.defaultLocale, name === undefined ? undefined : { name });
    }
    if (!existing) {
      if (!name) fail("Neue Kategorien brauchen einen „name“.");
      try {
        project = createCategory(project, { color: "#4F8F64", type: "custom", visible: true, defaultIconAssetId: null, ...patch, name: name!, id: key, now });
      } catch (error) { fail(error); }
      changes.push({ entity: "category", key, action: "create" });
      continue;
    }
    if (!Object.keys(patch).length) { changes.push({ entity: "category", key, action: "unchanged" }); continue; }
    let next = project;
    try { next = updateCategory(project, { categoryId: key, patch, now }); } catch (error) { fail(error); }
    const fields = changedFields(existing, next.categories.find((category) => category.id === key)!);
    if (fields.length) project = next;
    changes.push({ entity: "category", key, action: fields.length ? "update" : "unchanged", ...(fields.length ? { fields } : {}) });
  }

  for (const entry of pack.items ?? []) {
    const { key } = entry;
    const fail = (error: unknown): never => { throw new Error(`Punkt „${key}“: ${message(error)}`); };
    if (project.items.some((item) => item.members?.some((member) => member.id === key))) fail("Gruppenmitglieder lassen sich (noch) nicht über Pakete ändern.");
    const existing = project.items.find((item) => item.id === key);
    if (entry.category && !project.categories.some((category) => category.id === entry.category)) fail(`unbekannte Kategorie „${entry.category}“.`);
    const patch: Partial<MapItem> = {};
    if (entry.category !== undefined) patch.categoryId = entry.category;
    if (entry.coverFocusX !== undefined) patch.coverFocusX = entry.coverFocusX || undefined;
    if (entry.textSource !== undefined) patch.textSource = entry.textSource ?? undefined;
    for (const field of ["title", "subtitle", "description", "visible", "markerOverrides"] as const) {
      if (entry[field] !== undefined) (patch as Record<string, unknown>)[field] = entry[field];
    }
    if (entry.position) patch.position = toNormalized(key, entry.position);
    if (entry.images) {
      const ids = entry.images.map(assetId);
      patch.imageAssetIds = ids;
      patch.imageAssetId = ids[0] ?? null;
    }
    if (entry.imageCredits) {
      // Keyed by asset id like in the editor; credits of other photos of the point stay.
      const credits = { ...(existing?.imageCredits ?? {}) };
      for (const [ref, credit] of Object.entries(entry.imageCredits)) {
        if (!ref.startsWith("asset:") && !entry.images?.includes(ref)) fail(`Bildnachweis für „${ref}“: dieses Bild steht nicht unter „images“.`);
        credits[assetId(ref)] = credit;
      }
      patch.imageCredits = credits;
    }
    if (entry.facts) patch.facts = entry.facts.map((fact, index) => packFact(fact, `${key}-fact-${index + 1}`, project.defaultLocale, optionalAsset(fact.icon) ?? null));
    const base = { title: entry.title, subtitle: entry.subtitle, description: entry.description };
    if (Object.values(base).some((value) => value !== undefined) || entry.translations) {
      patch.translations = mergeTranslations(existing?.translations, entry.translations, project.defaultLocale, withoutUndefined(base));
    }
    const iconId = optionalAsset(entry.icon);

    if (!existing) {
      if (!entry.category || !entry.title || !entry.position) fail("Neue Punkte brauchen „category“, „title“ und „position“.");
      try {
        project = createItem(project, { ...patch, id: key, categoryId: entry.category!, title: entry.title!, position: patch.position!, now });
        if (iconId) project = updateItem(project, { itemId: key, patch: { iconAssetId: iconId }, now });
      } catch (error) { fail(error); }
      changes.push({ entity: "item", key, action: "create" });
      continue;
    }
    if (iconId !== undefined) patch.iconAssetId = iconId;
    if (!Object.keys(patch).length) { changes.push({ entity: "item", key, action: "unchanged" }); continue; }
    let next = project;
    try { next = updateItem(project, { itemId: key, patch, now }); } catch (error) { fail(error); }
    const fields = changedFields(existing, next.items.find((item) => item.id === key)!);
    if (fields.length) project = next;
    changes.push({ entity: "item", key, action: fields.length ? "update" : "unchanged", ...(fields.length ? { fields } : {}) });
  }

  if (pack.zoneSettings || pack.zoneCategories || pack.zones || pack.remove?.zones || pack.remove?.zoneCategories) {
    project = applyZones(project, pack, now, changes, (key, position) => toNormalized(key, position, "Zone"), optionalAsset);
  }

  return { project, changes };
}

/** Zone part of a pack: one map settings change, validated like the zone editor's. */
function applyZones(
  project: MapProject,
  pack: ContentPack,
  now: string,
  changes: ContentPackChange[],
  toNormalized: (key: string, position: z.infer<typeof PositionSchema>) => { x: number; y: number },
  optionalAsset: (ref: string | null | undefined) => string | null | undefined,
): MapProject {
  const before = project.mapSettings.zones;
  const firstChange = changes.length;
  let categories: ZoneCategory[] = [...(before?.categories ?? [])];
  let labels: Zone[] = [...(before?.labels ?? [])];
  let shared = { enabled: before?.enabled ?? DEFAULT_ZONES.enabled, threshold: before?.threshold ?? DEFAULT_ZONES.threshold, hideOverlapping: before?.hideOverlapping ?? false };
  const record = (entity: ContentPackChange["entity"], key: string, existing: object | undefined, next: object) => {
    const fields = existing ? changedFields(existing, next) : [];
    changes.push({ entity, key, action: !existing ? "create" : fields.length ? "update" : "unchanged", ...(fields.length ? { fields } : {}) });
  };

  for (const key of pack.remove?.zones ?? []) {
    if (!labels.some((zone) => zone.id === key)) throw new Error(`Zu löschende Zone „${key}“ existiert nicht.`);
    labels = labels.filter((zone) => zone.id !== key);
    changes.push({ entity: "zone", key, action: "remove" });
  }
  for (const key of pack.remove?.zoneCategories ?? []) {
    if (!categories.some((category) => category.id === key)) throw new Error(`Zu löschende Zonenkategorie „${key}“ existiert nicht.`);
    categories = categories.filter((category) => category.id !== key);
    // Like the editor: the zones stay, without a category.
    labels = labels.map((zone) => zone.categoryId === key ? withoutKey(zone, "categoryId") : zone);
    changes.push({ entity: "zoneCategory", key, action: "remove" });
  }

  if (pack.zoneSettings) {
    const next = { ...shared, ...withoutUndefinedFields(pack.zoneSettings) };
    record("zoneSettings", "zones", shared, next);
    shared = next;
  }

  for (const entry of pack.zoneCategories ?? []) {
    const { key, name, visible, hideAtZoom, appearance } = entry;
    const existing = categories.find((category) => category.id === key);
    if (!existing && !name) throw new Error(`Zonenkategorie „${key}“: Neue Zonenkategorien brauchen einen „name“.`);
    let next: ZoneCategory = { ...(existing ?? { id: key, name: name!, visible: true }) };
    if (name !== undefined) next = { ...next, name };
    if (visible !== undefined) next = { ...next, visible };
    if (hideAtZoom !== undefined) next = hideAtZoom === null ? withoutKey(next, "hideAtZoom") : { ...next, hideAtZoom };
    if (appearance !== undefined) next = appearance === null ? withoutKey(next, "appearance") : { ...next, appearance };
    try { next = ZoneCategorySchema.parse(next); } catch (error) { throw new Error(`Zonenkategorie „${key}“: ${message(error)}`); }
    record("zoneCategory", key, existing, next);
    categories = existing ? categories.map((category) => category.id === key ? next : category) : [...categories, next];
  }

  for (const entry of pack.zones ?? []) {
    const { key } = entry;
    const fail = (error: unknown): never => { throw new Error(`Zone „${key}“: ${message(error)}`); };
    const existing = labels.find((zone) => zone.id === key);
    if (!existing && (!entry.title || !entry.position)) fail("Neue Zonen brauchen „title“ und „position“.");
    if (entry.category && !categories.some((category) => category.id === entry.category)) fail(`unbekannte Zonenkategorie „${entry.category}“.`);
    let next: Zone = existing ?? EditorZoneSchema.parse({ id: key, title: entry.title, position: { x: 0, y: 0 } });
    if (entry.title !== undefined) next = { ...next, title: entry.title };
    if (entry.position) next = { ...next, position: toNormalized(key, entry.position) };
    if (entry.visible !== undefined) next = { ...next, visible: entry.visible };
    if (entry.category !== undefined) next = entry.category === null ? withoutKey(next, "categoryId") : { ...next, categoryId: entry.category };
    if (entry.appearance !== undefined) next = entry.appearance === null ? withoutKey(next, "appearanceOverride") : { ...next, appearanceOverride: entry.appearance };
    if (entry.image !== undefined) {
      let imageId: string | null | undefined = null;
      try { imageId = optionalAsset(entry.image); } catch (error) { fail(error); }
      next = imageId ? { ...next, imageAssetId: imageId } : withoutKey(next, "imageAssetId");
    }
    if (entry.imageHeight !== undefined) next = { ...next, imageHeight: entry.imageHeight };
    if (entry.translations) {
      const translations = { ...next.translations };
      for (const [locale, { title }] of Object.entries(entry.translations)) {
        if (locale === project.defaultLocale) next = { ...next, title };
        else translations[locale] = title;
      }
      next = { ...next, translations };
    }
    try { next = EditorZoneSchema.parse(next); } catch (error) { fail(error); }
    record("zone", key, existing, next);
    labels = existing ? labels.map((zone) => zone.id === key ? next : zone) : [...labels, next];
  }

  // Nothing to write: the draft (and its updatedAt) stays as it is.
  if (changes.slice(firstChange).every((change) => change.action === "unchanged")) return project;
  const zones: ZoneSettings = { ...DEFAULT_ZONES, ...before, ...shared, categories, labels };
  try {
    return updateMapSettings(project, { patch: { zones }, now });
  } catch (error) {
    throw new Error(`Zonen: ${message(error)}`);
  }
}

function withoutKey<T extends object, K extends keyof T>(value: T, key: K): T {
  const { [key]: _removed, ...rest } = value;
  void _removed;
  return rest as T;
}

function packFact(fact: z.infer<typeof PackFactSchema>, fallbackId: string, defaultLocale: string, iconAssetId: string | null): MapFact {
  return {
    id: fact.key ?? fallbackId,
    label: fact.label,
    value: fact.value,
    iconAssetId,
    translations: mergeTranslations(undefined, fact.translations, defaultLocale, { label: fact.label, value: fact.value }),
  };
}

/** Existing translations, the pack's translations, and the base texts as the default language. */
function mergeTranslations<T extends Record<string, string>>(
  existing: Record<string, Partial<T>> | undefined,
  incoming: Record<string, Partial<T>> | undefined,
  defaultLocale: string,
  base: Partial<T> | undefined,
): Record<string, Partial<T>> {
  const merged: Record<string, Partial<T>> = { ...existing };
  for (const [locale, values] of Object.entries(incoming ?? {})) merged[locale] = { ...merged[locale], ...values };
  if (base && Object.keys(base).length) merged[defaultLocale] = { ...merged[defaultLocale], ...base };
  return merged;
}

function withoutUndefined<T extends Record<string, string | undefined>>(value: T): Partial<Record<keyof T, string>> {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as Partial<Record<keyof T, string>>;
}

function changedFields(before: object, after: object): string[] {
  const left = before as Record<string, unknown>, right = after as Record<string, unknown>;
  return [...new Set([...Object.keys(left), ...Object.keys(right)])]
    .filter((field) => field !== "updatedAt" && field !== "createdAt" && JSON.stringify(left[field]) !== JSON.stringify(right[field]))
    .sort();
}

function message(error: unknown): string {
  if (error instanceof z.ZodError) return error.issues.map((issue) => `${issue.path.join(".") || "Eingabe"}: ${issue.message}`).join("; ");
  return error instanceof Error ? error.message : String(error);
}

/** Summary lines for people (German, like the editor). */
export function describeContentPackChanges(changes: readonly ContentPackChange[]): string[] {
  const label = { background: "Hintergrund", category: "Kategorie", item: "Punkt", zoneSettings: "Zonen-Einstellung", zoneCategory: "Zonenkategorie", zone: "Zone" } as const;
  const verb = { create: "neu", update: "geändert", unchanged: "unverändert", remove: "gelöscht" } as const;
  const counts = new Map<string, number>();
  for (const change of changes) counts.set(`${label[change.entity]} ${verb[change.action]}`, (counts.get(`${label[change.entity]} ${verb[change.action]}`) ?? 0) + 1);
  return [
    ...[...counts].map(([text, count]) => `${count} × ${text}`),
    ...changes.filter((change) => change.action !== "unchanged").map((change) => `  ${verb[change.action]}: ${label[change.entity]} ${change.key}${change.fields ? ` (${change.fields.join(", ")})` : ""}`),
  ];
}

/**
 * The draft as a pack (for reading, editing and applying again). Positions are pixels of the
 * background; media are `asset:<id>` references.
 */
export function exportContentPack(project: MapProject): ContentPack {
  const width = project.backgroundWidth, height = project.backgroundHeight;
  const round = (value: number) => Math.round(value * 10) / 10;
  const position = (entry: { position: { x: number; y: number } }) => width && height
    ? { x: round(entry.position.x * width), y: round(entry.position.y * height) }
    : { normalized: entry.position };
  const zones = project.mapSettings.zones;
  const asset = (id: string | null | undefined) => id ? `asset:${id}` : null;
  const others = <T>(translations: Record<string, T> | undefined) => {
    const rest = Object.fromEntries(Object.entries(translations ?? {}).filter(([locale]) => locale !== project.defaultLocale));
    return Object.keys(rest).length ? rest : undefined;
  };
  const text = <T extends Record<string, string>>(fallback: T, translations: Record<string, Partial<T>> | undefined) =>
    ({ ...fallback, ...withoutUndefined(translations?.[project.defaultLocale] ?? {}) }) as T;
  return ContentPackSchema.parse({
    format: CONTENT_PACK_FORMAT,
    version: 1,
    ...(width && height ? { reference: { width, height } } : {}),
    categories: [...project.categories].sort((a, b) => a.sortOrder - b.sortOrder).map((category) => {
      const { id, name, translations, defaultIconAssetId, showAtZoom, ...style } = category;
      return withoutUndefinedFields({ key: id, ...style, name: text({ name }, translations).name, icon: asset(defaultIconAssetId), showAtZoom, translations: others(translations) });
    }),
    items: project.items.filter((item) => !item.members?.length).map((item) => {
      const texts = text({ title: item.title, subtitle: item.subtitle, description: item.description }, item.translations);
      return withoutUndefinedFields({
        key: item.id,
        category: item.categoryId,
        title: texts.title,
        // Empty texts stay out of the pack, so applying it again does not write them.
        subtitle: texts.subtitle || undefined,
        description: texts.description || undefined,
        position: position(item),
        icon: asset(item.iconAssetId),
        images: (item.imageAssetIds?.length ? item.imageAssetIds : item.imageAssetId ? [item.imageAssetId] : []).map((id) => `asset:${id}`),
        coverFocusX: item.coverFocusX,
        imageCredits: item.imageCredits && Object.keys(item.imageCredits).length
          ? Object.fromEntries(Object.entries(item.imageCredits).map(([id, credit]) => [`asset:${id}`, credit]))
          : undefined,
        facts: item.facts.map((fact) => withoutUndefinedFields({ key: fact.id, ...text({ label: fact.label, value: fact.value }, fact.translations), icon: asset(fact.iconAssetId), translations: others(fact.translations) })),
        visible: item.visible,
        markerOverrides: item.markerOverrides ?? undefined,
        translations: others(item.translations),
        textSource: item.textSource,
      });
    }),
    ...(zones ? {
      zoneSettings: { enabled: zones.enabled, threshold: zones.threshold, hideOverlapping: zones.hideOverlapping ?? false },
      zoneCategories: (zones.categories ?? []).map((category) => withoutUndefinedFields({
        key: category.id, name: category.name, visible: category.visible, hideAtZoom: category.hideAtZoom, appearance: category.appearance,
      })),
      zones: zones.labels.map((zone) => {
        const translations = Object.fromEntries(Object.entries(zone.translations).filter(([locale, title]) => locale !== project.defaultLocale && title.trim()).map(([locale, title]) => [locale, { title }]));
        return withoutUndefinedFields({
          key: zone.id,
          title: zone.title || undefined,
          category: zone.categoryId,
          position: position(zone),
          visible: zone.visible,
          appearance: zone.appearanceOverride,
          image: zone.imageAssetId ? `asset:${zone.imageAssetId}` : undefined,
          imageHeight: zone.imageHeight,
          translations: Object.keys(translations).length ? translations : undefined,
        });
      }),
    } : {}),
  });
}

function withoutUndefinedFields<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}
