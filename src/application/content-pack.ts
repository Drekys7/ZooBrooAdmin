import { z } from "zod";
import {
  CategoryTypeSchema,
  LocaleCodeSchema,
  MarkerOverridesSchema,
  MarkerStyleSchema,
  type Asset,
  type AssetKind,
  type MapCategory,
  type MapFact,
  type MapItem,
  type MapProject,
} from "../domain";
import { createCategory, createItem, deleteCategory, deleteItem, setBackground, updateCategory, updateItem } from "./commands";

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
  /** Replaces all facts of the point. */
  facts: z.array(PackFactSchema).optional(),
  visible: z.boolean().optional(),
  markerOverrides: MarkerOverridesSchema.nullable().optional(),
  translations: z.record(LocaleCodeSchema, z.object({ title: z.string(), subtitle: z.string(), description: z.string() }).partial().strict()).optional(),
}).strict();

export const ContentPackSchema = z.object({
  format: z.literal(CONTENT_PACK_FORMAT),
  version: z.literal(1),
  /** Size of the image the pixel positions refer to. */
  reference: z.object({ width: z.number().positive(), height: z.number().positive() }).strict().optional(),
  background: z.object({ file: FileRefSchema }).strict().optional(),
  categories: z.array(PackCategorySchema).optional(),
  items: z.array(PackItemSchema).optional(),
  remove: z.object({ items: z.array(KeySchema).optional(), categories: z.array(KeySchema).optional() }).strict().optional(),
}).strict().superRefine((pack, context) => {
  for (const [name, entries] of [["categories", pack.categories], ["items", pack.items]] as const) {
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
  return [...uses].map(([ref, kind]) => ({ ref, kind }));
}

export type ContentPackChange = {
  entity: "background" | "category" | "item";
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
  const toNormalized = (key: string, position: z.infer<typeof PositionSchema>) => {
    if ("normalized" in position) return position.normalized;
    if (!reference) throw new Error(`Punkt „${key}“: Pixelposition ohne Bezugsgröße. Bitte „reference“ angeben oder zuerst eine Hintergrundkarte setzen.`);
    const normalized = { x: position.x / reference.width, y: position.y / reference.height };
    if (normalized.x < 0 || normalized.x > 1 || normalized.y < 0 || normalized.y > 1) {
      throw new Error(`Punkt „${key}“: Position ${position.x}, ${position.y} liegt außerhalb der Bezugsgröße ${reference.width} × ${reference.height}.`);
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
    const { key, icon, translations, name, showAtZoom, ...style } = entry;
    const existing = project.categories.find((category) => category.id === key);
    const fail = (error: unknown): never => { throw new Error(`Kategorie „${key}“: ${message(error)}`); };
    const patch: Partial<MapCategory> = { ...style };
    const iconId = optionalAsset(icon);
    if (iconId !== undefined) patch.defaultIconAssetId = iconId;
    if (showAtZoom !== undefined) patch.showAtZoom = showAtZoom ?? undefined;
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
    for (const field of ["title", "subtitle", "description", "visible", "markerOverrides"] as const) {
      if (entry[field] !== undefined) (patch as Record<string, unknown>)[field] = entry[field];
    }
    if (entry.position) patch.position = toNormalized(key, entry.position);
    if (entry.images) {
      const ids = entry.images.map(assetId);
      patch.imageAssetIds = ids;
      patch.imageAssetId = ids[0] ?? null;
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

  return { project, changes };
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
  const label = { background: "Hintergrund", category: "Kategorie", item: "Punkt" } as const;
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
  const position = (item: MapItem) => width && height
    ? { x: round(item.position.x * width), y: round(item.position.y * height) }
    : { normalized: item.position };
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
        facts: item.facts.map((fact) => withoutUndefinedFields({ key: fact.id, ...text({ label: fact.label, value: fact.value }, fact.translations), icon: asset(fact.iconAssetId), translations: others(fact.translations) })),
        visible: item.visible,
        markerOverrides: item.markerOverrides ?? undefined,
        translations: others(item.translations),
      });
    }),
  });
}

function withoutUndefinedFields<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined)) as T;
}
