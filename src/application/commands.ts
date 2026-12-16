import { z } from "zod";
import { zoneAppearance } from '../domain/zones';
import {
  CategoryTypeSchema,
  EntityIdSchema,
  MapBackgroundColorSchema,
  MapCategorySchema,
  MapFactSchema,
  MapItemSchema,
  MapGroupMemberSchema,
  MapEventSchema,
  MapSettingsSchema,
  LocaleCodeSchema,
  MarkerOverridesSchema,
  MapProjectSchema,
  normalizePosition,
  stripItemSubtitleTranslations,
  seedProjectTranslations,
  createId,
  projectProfile,
  ZooProfileSchema,
  type MapProject,
  type ZooProfile,
} from "../domain";

const RawPositionSchema = z.object({ x: z.number().finite(), y: z.number().finite() });
const NullableIdSchema = EntityIdSchema.nullable();

export const CreateItemInputSchema = z.object({
  id: EntityIdSchema.optional(),
  categoryId: EntityIdSchema,
  type: CategoryTypeSchema.optional(),
  title: z.string().trim().min(1).default("Neuer Punkt"),
  subtitle: z.string().default(""),
  description: z.string().default(""),
  iconAssetId: NullableIdSchema.optional().default(null),
  imageAssetId: NullableIdSchema.optional().default(null),
  imageAssetIds: z.array(EntityIdSchema).optional().default([]),
  coverFocusX: MapItemSchema.shape.coverFocusX,
  colorOverride: z.string().regex(/^#[0-9a-f]{6}$/i).nullable().optional().default(null),
  markerOverrides: MarkerOverridesSchema.nullable().optional().default(null),
  position: RawPositionSchema,
  facts: z.array(MapFactSchema).default([]),
  visible: z.boolean().default(true),
  translations: MapItemSchema.shape.translations,
  members: MapItemSchema.shape.members,
  groupBadgeColor: MapItemSchema.shape.groupBadgeColor,
  now: z.string().datetime().optional(),
});

export const UpdateItemInputSchema = z.object({
  itemId: EntityIdSchema,
  patch: z
    .object({
      categoryId: EntityIdSchema,
      type: CategoryTypeSchema,
      title: z.string().trim().min(1),
      subtitle: z.string(),
      description: z.string(),
      iconAssetId: NullableIdSchema,
      imageAssetId: NullableIdSchema,
      imageAssetIds: z.array(EntityIdSchema),
      imageCredits: MapItemSchema.shape.imageCredits,
      coverFocusX: MapItemSchema.shape.coverFocusX,
      colorOverride: z.string().regex(/^#[0-9a-f]{6}$/i).nullable(),
      markerOverrides: MarkerOverridesSchema.nullable(),
      position: RawPositionSchema,
      facts: z.array(MapFactSchema),
      visible: z.boolean(),
      translations: MapItemSchema.shape.translations,
      members: MapItemSchema.shape.members,
      groupBadgeColor: MapItemSchema.shape.groupBadgeColor,
      reviewed: MapItemSchema.shape.reviewed,
      textSource: MapItemSchema.shape.textSource,
    })
    .partial()
    .refine((patch) => Object.keys(patch).length > 0, "Patch cannot be empty"),
  now: z.string().datetime().optional(),
});

export const MoveItemInputSchema = z.object({
  itemId: EntityIdSchema,
  position: RawPositionSchema,
  now: z.string().datetime().optional(),
});

export const DuplicateItemInputSchema = z.object({
  itemId: EntityIdSchema,
  id: EntityIdSchema.optional(),
  offset: RawPositionSchema.default({ x: 0.02, y: 0.02 }),
  title: z.string().trim().min(1).optional(),
  now: z.string().datetime().optional(),
});

export const DeleteItemInputSchema = z.object({ itemId: EntityIdSchema, now: z.string().datetime().optional() });

export const CreateEventInputSchema = MapEventSchema.omit({ id: true, createdAt: true, updatedAt: true }).extend({
  id: EntityIdSchema.optional(),
  now: z.string().datetime().optional(),
});

export const UpdateEventInputSchema = z.object({
  eventId: EntityIdSchema,
  patch: MapEventSchema.omit({ id: true, createdAt: true, updatedAt: true }).partial().refine((patch) => Object.keys(patch).length > 0),
  now: z.string().datetime().optional(),
});

export const DeleteEventInputSchema = z.object({ eventId: EntityIdSchema, now: z.string().datetime().optional() });
export const DeleteEventsInputSchema = z.object({
  eventIds: z.array(EntityIdSchema).min(1),
  now: z.string().datetime().optional(),
});

export const CreateCategoryInputSchema = MapCategorySchema.omit({ id: true, sortOrder: true }).extend({
  id: EntityIdSchema.optional(),
  sortOrder: z.number().int().nonnegative().optional(),
  now: z.string().datetime().optional(),
});

export const UpdateCategoryInputSchema = z.object({
  categoryId: EntityIdSchema,
  patch: MapCategorySchema.omit({ id: true }).partial().refine((patch) => Object.keys(patch).length > 0),
  now: z.string().datetime().optional(),
});

export const DeleteCategoryInputSchema = z.object({
  categoryId: EntityIdSchema,
  deleteItems: z.boolean().default(true),
  now: z.string().datetime().optional(),
});

export const SetBackgroundInputSchema = z.union([
  z.object({ assetId: z.null(), now: z.string().datetime().optional() }),
  z.object({
    assetId: EntityIdSchema,
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    now: z.string().datetime().optional(),
  }),
]);

export const SetBackgroundColorInputSchema = z.object({
  color: MapBackgroundColorSchema,
  now: z.string().datetime().optional(),
});

export const UpdateMapSettingsInputSchema = z.object({
  patch: MapSettingsSchema.partial().refine((patch) => Object.keys(patch).length > 0, "Patch cannot be empty"),
  now: z.string().datetime().optional(),
});

export const UpdateProjectLanguagesInputSchema = z.object({
  defaultLocale: LocaleCodeSchema,
  enabledLocales: z.array(LocaleCodeSchema).min(1),
  now: z.string().datetime().optional(),
});

export const UpdateProfileInputSchema = z.object({
  patch: z.record(z.string(), z.unknown()).refine((patch) => Object.keys(patch).length > 0, "Patch cannot be empty"),
  now: z.string().datetime().optional(),
});

/** Optional profile texts: an empty form field removes the value. */
const OPTIONAL_PROFILE_TEXT = ["websiteUrl", "ticketsUrl", "imprintUrl", "privacyUrl", "phone", "email", "address", "openingHours"] as const;

export type UpdateProfileInput = { patch: { [K in keyof ZooProfile]?: ZooProfile[K] | "" }; now?: string };
export type CreateItemInput = z.input<typeof CreateItemInputSchema>;
export type UpdateItemInput = z.input<typeof UpdateItemInputSchema>;
export type MoveItemInput = z.input<typeof MoveItemInputSchema>;
export type DuplicateItemInput = z.input<typeof DuplicateItemInputSchema>;
export type DeleteItemInput = z.input<typeof DeleteItemInputSchema>;
export type CreateEventInput = z.input<typeof CreateEventInputSchema>;
export type UpdateEventInput = z.input<typeof UpdateEventInputSchema>;
export type DeleteEventInput = z.input<typeof DeleteEventInputSchema>;
export type DeleteEventsInput = z.input<typeof DeleteEventsInputSchema>;
export type CreateCategoryInput = z.input<typeof CreateCategoryInputSchema>;
export type UpdateCategoryInput = z.input<typeof UpdateCategoryInputSchema>;
export type DeleteCategoryInput = z.input<typeof DeleteCategoryInputSchema>;
export type SetBackgroundInput = z.input<typeof SetBackgroundInputSchema>;
export type SetBackgroundColorInput = z.input<typeof SetBackgroundColorInputSchema>;
export type UpdateMapSettingsInput = z.input<typeof UpdateMapSettingsInputSchema>;
export type UpdateProjectLanguagesInput = z.input<typeof UpdateProjectLanguagesInputSchema>;

const timestamp = (now?: string) => now ?? new Date().toISOString();

function checkedProject(project: MapProject): MapProject {
  return MapProjectSchema.parse(project);
}

function finish(project: MapProject): MapProject {
  return MapProjectSchema.parse(project);
}

function requireCategory(project: MapProject, id: string) {
  const category = project.categories.find((candidate) => candidate.id === id);
  if (!category) throw new Error(`Category not found: ${id}`);
  return category;
}

function requireItem(project: MapProject, id: string) {
  const item = project.items.find((candidate) => candidate.id === id);
  if (!item) throw new Error(`Item not found: ${id}`);
  return item;
}

function requireEvent(project: MapProject, id: string) {
  const event = project.events.find((candidate) => candidate.id === id);
  if (!event) throw new Error(`Event not found: ${id}`);
  return event;
}

export function createItem(projectValue: MapProject, inputValue: CreateItemInput): MapProject {
  const project = checkedProject(projectValue);
  const input = CreateItemInputSchema.parse(inputValue);
  const category = requireCategory(project, input.categoryId);
  const id = input.id ?? createId();
  if (project.items.some((item) => item.id === id)) throw new Error(`Item already exists: ${id}`);
  const now = timestamp(input.now);
  const type = input.type ?? category.type;
  const translations = input.translations ?? { [project.defaultLocale]: { title: input.title, ...(type === 'animal' ? {} : { subtitle: input.subtitle }), description: input.description } };
  const item = MapItemSchema.parse({
    ...input,
    id,
    type,
    subtitle: type === 'animal' ? '' : input.subtitle,
    translations: type === 'animal' ? stripItemSubtitleTranslations(translations) : translations,
    facts: input.facts.map((fact) => ({ ...fact, translations: fact.translations ?? { [project.defaultLocale]: { label: fact.label, value: fact.value } } })),
    position: normalizePosition(input.position),
    createdAt: now,
    updatedAt: now,
  });
  return finish({ ...project, items: [...project.items, item], updatedAt: now });
}

export function updateItem(projectValue: MapProject, inputValue: UpdateItemInput): MapProject {
  const project = checkedProject(projectValue);
  const input = UpdateItemInputSchema.parse(inputValue);
  const parent = project.items.find((item) => item.members?.some((member) => member.id === input.itemId));
  const current = parent?.members?.find((member) => member.id === input.itemId) ?? requireItem(project, input.itemId);
  if (input.patch.iconAssetId !== undefined && input.patch.iconAssetId !== current.iconAssetId) {
    const overrides = { ...current.markerOverrides, ...input.patch.markerOverrides };
    if (input.patch.iconAssetId) overrides.color = '#FFFFFF';
    else delete overrides.color;
    input.patch.markerOverrides = Object.keys(overrides).length ? overrides : null;
    input.patch.colorOverride = null;
  }
  if (parent) {
    const now = timestamp(input.now);
    const members = parent.members!.map((member) => member.id === input.itemId
      ? MapGroupMemberSchema.parse({ ...member, ...input.patch, id: member.id }) : member);
    return finish({ ...project, updatedAt: now, items: project.items.map((item) => item.id === parent.id ? { ...item, members, updatedAt: now } : item) });
  }
  const existing = requireItem(project, input.itemId);
  const category = input.patch.categoryId ? requireCategory(project, input.patch.categoryId) : undefined;
  const now = timestamp(input.now);
  const patch = { ...input.patch, ...(input.patch.position ? { position: normalizePosition(input.patch.position) } : {}) };
  if (category && input.patch.type === undefined) patch.type = category.type;
  const candidate = { ...existing, ...patch, updatedAt: now };
  const item = MapItemSchema.parse(candidate.type === 'animal' ? {
    ...candidate,
    subtitle: '',
    translations: stripItemSubtitleTranslations(candidate.translations),
  } : candidate);
  return finish({ ...project, items: project.items.map((value) => (value.id === item.id ? item : value)), updatedAt: now });
}

export function moveItem(project: MapProject, inputValue: MoveItemInput): MapProject {
  const input = MoveItemInputSchema.parse(inputValue);
  return updateItem(project, { itemId: input.itemId, patch: { position: normalizePosition(input.position) }, now: input.now });
}

export function duplicateItem(projectValue: MapProject, inputValue: DuplicateItemInput): MapProject {
  const project = checkedProject(projectValue);
  const input = DuplicateItemInputSchema.parse(inputValue);
  const source = requireItem(project, input.itemId);
  const id = input.id ?? createId();
  if (project.items.some((item) => item.id === id)) throw new Error(`Item already exists: ${id}`);
  const now = timestamp(input.now);
  const item = MapItemSchema.parse({
    ...source,
    id,
    title: input.title ?? `${source.title} (Kopie)`,
    position: normalizePosition({ x: source.position.x + input.offset.x, y: source.position.y + input.offset.y }),
    facts: source.facts.map((fact) => ({ ...fact, id: createId() })),
    members: source.members?.map((member) => ({ ...member, id: createId(), reviewed: undefined, facts: member.facts.map((fact) => ({ ...fact, id: createId() })) })),
    // A copy gets its own texts and has to be checked again.
    reviewed: undefined,
    createdAt: now,
    updatedAt: now,
  });
  return finish({ ...project, items: [...project.items, item], updatedAt: now });
}

export function deleteItem(projectValue: MapProject, inputValue: DeleteItemInput): MapProject {
  const project = checkedProject(projectValue);
  const input = DeleteItemInputSchema.parse(inputValue);
  requireItem(project, input.itemId);
  const now = timestamp(input.now);
  return finish({
    ...project,
    items: project.items.filter((item) => item.id !== input.itemId),
    events: project.events.map((event) => event.relatedItemId === input.itemId ? { ...event, relatedItemId: null, updatedAt: now } : event),
    profile: withoutEntrance(project.profile, new Set([input.itemId])),
    updatedAt: now,
  });
}

function withoutEntrance(profile: ZooProfile | undefined, deletedItemIds: ReadonlySet<string>): ZooProfile | undefined {
  return profile?.mainEntranceItemId && deletedItemIds.has(profile.mainEntranceItemId) ? { ...profile, mainEntranceItemId: null } : profile;
}

export function updateProfile(projectValue: MapProject, inputValue: UpdateProfileInput): MapProject {
  const project = checkedProject(projectValue);
  const input = UpdateProfileInputSchema.parse(inputValue);
  const next: Record<string, unknown> = { ...projectProfile(project), ...input.patch };
  for (const key of OPTIONAL_PROFILE_TEXT) {
    if (typeof next[key] === "string" && !(next[key] as string).trim()) delete next[key];
  }
  if (next.mainEntranceItemId === "") next.mainEntranceItemId = null;
  if (next.logoAssetId === "") next.logoAssetId = null;
  const profile = ZooProfileSchema.parse(next);
  if (profile.mainEntranceItemId) requireItem(project, profile.mainEntranceItemId);
  return finish({ ...project, profile, updatedAt: timestamp(input.now) });
}

export function createEvent(projectValue: MapProject, inputValue: CreateEventInput): MapProject {
  const project = checkedProject(projectValue);
  const input = CreateEventInputSchema.parse(inputValue);
  if (input.relatedItemId) requireItem(project, input.relatedItemId);
  const id = input.id ?? createId();
  if (project.events.some((event) => event.id === id)) throw new Error(`Event already exists: ${id}`);
  const now = timestamp(input.now);
  const event = MapEventSchema.parse({
    ...input,
    id,
    translations: input.translations ?? { [project.defaultLocale]: { title: input.title, description: input.description, location: input.location } },
    createdAt: now,
    updatedAt: now,
  });
  return finish({ ...project, events: [...project.events, event], updatedAt: now });
}

export function updateEvent(projectValue: MapProject, inputValue: UpdateEventInput): MapProject {
  const project = checkedProject(projectValue);
  const input = UpdateEventInputSchema.parse(inputValue);
  const existing = requireEvent(project, input.eventId);
  if (input.patch.relatedItemId) requireItem(project, input.patch.relatedItemId);
  const now = timestamp(input.now);
  const event = MapEventSchema.parse({ ...existing, ...input.patch, updatedAt: now });
  return finish({ ...project, events: project.events.map((value) => value.id === event.id ? event : value), updatedAt: now });
}

export function deleteEvent(projectValue: MapProject, inputValue: DeleteEventInput): MapProject {
  const project = checkedProject(projectValue);
  const input = DeleteEventInputSchema.parse(inputValue);
  requireEvent(project, input.eventId);
  const now = timestamp(input.now);
  return finish({ ...project, events: project.events.filter((event) => event.id !== input.eventId), updatedAt: now });
}

export function deleteEvents(projectValue: MapProject, inputValue: DeleteEventsInput): MapProject {
  const project = checkedProject(projectValue);
  const input = DeleteEventsInputSchema.parse(inputValue);
  const ids = new Set(input.eventIds);
  for (const id of ids) requireEvent(project, id);
  const now = timestamp(input.now);
  return finish({ ...project, events: project.events.filter((event) => !ids.has(event.id)), updatedAt: now });
}

export function createCategory(projectValue: MapProject, inputValue: CreateCategoryInput): MapProject {
  const project = checkedProject(projectValue);
  const input = CreateCategoryInputSchema.parse(inputValue);
  const id = input.id ?? createId();
  if (project.categories.some((category) => category.id === id)) throw new Error(`Category already exists: ${id}`);
  const category = MapCategorySchema.parse({
    ...input,
    id,
    translations: input.translations ?? { [project.defaultLocale]: { name: input.name } },
    sortOrder: input.sortOrder ?? project.categories.length,
  });
  const now = timestamp(input.now);
  return finish({ ...project, categories: [...project.categories, category], updatedAt: now });
}

export function updateCategory(projectValue: MapProject, inputValue: UpdateCategoryInput): MapProject {
  const project = checkedProject(projectValue);
  const input = UpdateCategoryInputSchema.parse(inputValue);
  const existing = requireCategory(project, input.categoryId);
  const category = MapCategorySchema.parse({ ...existing, ...input.patch });
  const now = timestamp(input.now);
  const items = input.patch.type
    ? project.items.map((item) => (item.categoryId === category.id ? { ...item, type: category.type, updatedAt: now } : item))
    : project.items;
  return finish({ ...project, categories: project.categories.map((value) => (value.id === category.id ? category : value)), items, updatedAt: now });
}

export function deleteCategory(projectValue: MapProject, inputValue: DeleteCategoryInput): MapProject {
  const project = checkedProject(projectValue);
  const input = DeleteCategoryInputSchema.parse(inputValue);
  requireCategory(project, input.categoryId);
  const hasItems = project.items.some((item) => item.categoryId === input.categoryId);
  if (hasItems && !input.deleteItems) throw new Error(`Category ${input.categoryId} is not empty`);
  const now = timestamp(input.now);
  const deletedItemIds = new Set(project.items.filter((item) => item.categoryId === input.categoryId).map((item) => item.id));
  return finish({
    ...project,
    categories: project.categories.filter((category) => category.id !== input.categoryId),
    items: project.items.filter((item) => item.categoryId !== input.categoryId),
    events: project.events.map((event) => event.relatedItemId && deletedItemIds.has(event.relatedItemId) ? { ...event, relatedItemId: null, updatedAt: now } : event),
    profile: withoutEntrance(project.profile, deletedItemIds),
    updatedAt: now,
  });
}

export function setBackground(projectValue: MapProject, inputValue: SetBackgroundInput): MapProject {
  const project = checkedProject(projectValue);
  const input = SetBackgroundInputSchema.parse(inputValue);
  const now = timestamp(input.now);
  return finish({
    ...project,
    backgroundAssetId: input.assetId,
    backgroundWidth: input.assetId === null ? null : input.width,
    backgroundHeight: input.assetId === null ? null : input.height,
    updatedAt: now,
  });
}

export function setBackgroundColor(
  projectValue: MapProject,
  inputValue: SetBackgroundColorInput,
): MapProject {
  const project = checkedProject(projectValue);
  const input = SetBackgroundColorInputSchema.parse(inputValue);
  const now = timestamp(input.now);
  return finish({
    ...project,
    backgroundColor: input.color.toUpperCase(),
    updatedAt: now,
  });
}

export function updateMapSettings(
  projectValue: MapProject,
  inputValue: UpdateMapSettingsInput,
): MapProject {
  const project = checkedProject(projectValue);
  const input = UpdateMapSettingsInputSchema.parse(inputValue);
  if (input.patch.zones && !input.patch.zones.appearance) {
    input.patch.zones.appearance = zoneAppearance(project.mapSettings.zones ?? input.patch.zones);
  }
  const now = timestamp(input.now);
  return finish({
    ...project,
    mapSettings: { ...project.mapSettings, ...input.patch },
    updatedAt: now,
  });
}

export function updateProjectLanguages(projectValue: MapProject, inputValue: UpdateProjectLanguagesInput): MapProject {
  const project = seedProjectTranslations(checkedProject(projectValue));
  const input = UpdateProjectLanguagesInputSchema.parse(inputValue);
  const enabledLocales = [...new Set(input.enabledLocales)];
  if (!enabledLocales.includes(input.defaultLocale)) enabledLocales.unshift(input.defaultLocale);
  return finish({
    ...project,
    defaultLocale: input.defaultLocale,
    enabledLocales,
    updatedAt: timestamp(input.now),
  });
}
