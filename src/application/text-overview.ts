import { groupEntries } from "../domain/groups";
import { hasTranslationValue } from "../domain/localization";
import type { MapCategory, MapFact, MapItem, MapProject, TextSource } from "../domain/models";

export const TEXT_SOURCE_LABELS: Record<TextSource, { label: string; short: string }> = {
  "zoo-website": { label: "Website des Zoos", short: "Website" },
  zoobroo: { label: "Vom Entwicklungsteam verfasst", short: "Entwicklungsteam" },
  zoo: { label: "Vom Zoo", short: "Vom Zoo" },
};

/** Filter by origin of the texts; "none" = points without a source. */
export type TextSourceFilter = TextSource | "none" | "";

export function matchesTextSource(entry: TextEntry, source: TextSourceFilter): boolean {
  if (!source) return true;
  return source === "none" ? !entry.item.textSource : entry.item.textSource === source;
}

/** Texts of a point that visitors read. Animals have no subtitle. */
export type ItemTextField = "title" | "subtitle" | "description";
export type FactTextField = "label" | "value";

/** One row of the Texte section: a point or a member of a group (merged with its parent like in the inspector). */
export interface TextEntry {
  item: MapItem;
  rootId: string;
  member: boolean;
  category: MapCategory | undefined;
}

export type TextFilter = "all" | "noDescription" | "untranslated" | "unreviewed" | "reviewed";

export function itemTextFields(item: Pick<MapItem, "type">): ItemTextField[] {
  return item.type === "animal" ? ["title", "description"] : ["title", "subtitle", "description"];
}

/** Text of the point in exactly this language: no fallback to another language except the base text of the main language. */
export function itemText(item: MapItem, field: ItemTextField, locale: string, defaultLocale: string): string {
  const value = item.translations?.[locale]?.[field];
  if (typeof value === "string") return value;
  return locale === defaultLocale ? item[field] : "";
}

export function factText(fact: MapFact, field: FactTextField, locale: string, defaultLocale: string): string {
  const value = fact.translations?.[locale]?.[field];
  if (typeof value === "string") return value;
  return locale === defaultLocale ? fact[field] : "";
}

/** Every point and group member in map order: by category, then by name in the main language. */
export function textEntries(project: MapProject): TextEntry[] {
  const categories = new Map(project.categories.map((category) => [category.id, category]));
  const name = (item: MapItem) => itemText(item, "title", project.defaultLocale, project.defaultLocale);
  const roots = [...project.items].sort((a, b) =>
    (categories.get(a.categoryId)?.sortOrder ?? Number.MAX_SAFE_INTEGER) - (categories.get(b.categoryId)?.sortOrder ?? Number.MAX_SAFE_INTEGER)
    || name(a).localeCompare(name(b), "de"),
  );
  return roots.flatMap((root) => groupEntries(root).map((item, index) => ({
    item,
    rootId: root.id,
    member: index > 0,
    category: categories.get(root.categoryId),
  })));
}

export function hasDescription(item: MapItem, defaultLocale: string): boolean {
  return itemText(item, "description", defaultLocale, defaultLocale).trim().length > 0;
}

/**
 * Texts that exist in the main language but not yet in `locale` (name, subtitle, description and
 * every fact label and value). An empty text in the main language needs no translation.
 */
export function missingTranslations(item: MapItem, locale: string, defaultLocale: string): number {
  if (locale === defaultLocale) return 0;
  let missing = 0;
  for (const field of itemTextFields(item)) {
    if (itemText(item, field, defaultLocale, defaultLocale).trim() && !hasTranslationValue(item.translations?.[locale], field)) missing += 1;
  }
  for (const fact of item.facts) {
    for (const field of ["label", "value"] as const) {
      if (factText(fact, field, defaultLocale, defaultLocale).trim() && !hasTranslationValue(fact.translations?.[locale], field)) missing += 1;
    }
  }
  return missing;
}

export function matchesTextFilter(entry: TextEntry, filter: TextFilter, compareLocale: string | null, defaultLocale: string): boolean {
  switch (filter) {
    case "noDescription": return !hasDescription(entry.item, defaultLocale);
    case "untranslated": return compareLocale ? missingTranslations(entry.item, compareLocale, defaultLocale) > 0 : false;
    case "unreviewed": return !entry.item.reviewed;
    case "reviewed": return Boolean(entry.item.reviewed);
    default: return true;
  }
}

export function matchesTextSearch(entry: TextEntry, search: string, locales: readonly string[], defaultLocale: string): boolean {
  const query = search.trim().toLocaleLowerCase("de");
  if (!query) return true;
  return locales.some((locale) => itemTextFields(entry.item).some((field) => itemText(entry.item, field, locale, defaultLocale).toLocaleLowerCase("de").includes(query)));
}

/** Patch for `updateItem` that writes one text of the point in one language and keeps the other languages. */
export function itemTextPatch(item: MapItem, locale: string, field: ItemTextField, value: string): Partial<MapItem> {
  return { translations: { ...(item.translations ?? {}), [locale]: { ...(item.translations?.[locale] ?? {}), [field]: value } } };
}

/** Patch for `updateItem` that writes the label or value of one fact in one language. */
export function factTextPatch(item: MapItem, factId: string, locale: string, field: FactTextField, value: string): Partial<MapItem> {
  return {
    facts: item.facts.map((fact) => fact.id === factId
      ? { ...fact, translations: { ...(fact.translations ?? {}), [locale]: { ...(fact.translations?.[locale] ?? {}), [field]: value } } }
      : fact),
  };
}
