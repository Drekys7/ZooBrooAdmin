import { publishedZoneSettings, zoneAppearance } from '../domain/zones';
import {
  categoryIconScale,
  categoryIconContentScale,
  categoryIconBackgroundColor,
  categoryColorizeIcon,
  categoryMarkerStyle,
  categoryOutlineColor,
  categoryOutlineEnabled,
  categoryOutlineWidth,
  categoryShadowBlur,
  categoryShadowColor,
  categoryShadowEnabled,
  categoryShadowOpacity,
  eventLifecycleStatus,
  stripItemSubtitleTranslations,
  projectProfile,
  type MapProject,
} from "../domain";
import {
  PublishedZooMapSchema,
  type PublishedAsset,
  type PublishedZooMap,
} from "../public-contract";
import type { PublicationSummary } from "./repositories";

export type AssetUrlResolver = (assetId: string) => string;

/** Stable local reference; a Firebase composition root can inject an HTTPS resolver. */
export const defaultAssetUrlResolver: AssetUrlResolver = (assetId) => `asset://${encodeURIComponent(assetId)}`;

function publishedAsset(
  assetId: string | null | undefined,
  resolveAssetUrl: AssetUrlResolver,
): PublishedAsset | null {
  if (!assetId) return null;
  const url = resolveAssetUrl(assetId);
  if (!url.trim()) throw new Error(`Asset URL resolver returned an empty URL for ${assetId}`);
  return { assetId, url };
}

export function buildPublishedSnapshot(
  project: MapProject,
  version: number,
  publishedAt = new Date().toISOString(),
  resolveAssetUrl: AssetUrlResolver = defaultAssetUrlResolver,
): PublishedZooMap {
  if (!project.backgroundAssetId || !project.backgroundWidth || !project.backgroundHeight) {
    throw new Error("Project must have a background before it can be published");
  }

  const backgroundAsset = publishedAsset(project.backgroundAssetId, resolveAssetUrl);
  if (!backgroundAsset) throw new Error("Unable to resolve the project background");
  const publishedClock = new Date(publishedAt);
  const { logoAssetId, mainEntranceItemId, ...profile } = projectProfile(project);

  return PublishedZooMapSchema.parse({
    profile: { ...profile, logo: publishedAsset(logoAssetId, resolveAssetUrl), mainEntranceItemId: mainEntranceItemId ?? null },
    schemaVersion: project.schemaVersion,
    projectId: project.id,
    version,
    publishedAt,
    background: {
      ...backgroundAsset,
      width: project.backgroundWidth,
      height: project.backgroundHeight,
      color: project.backgroundColor,
    },
    mapSettings: {
      // Publish visitor settings only; factIcons is the editor's reusable icon library.
      minZoomScale: project.mapSettings.minZoomScale,
      maxZoomScale: project.mapSettings.maxZoomScale,
      navigationPaddingX: project.mapSettings.navigationPaddingX,
      navigationPaddingY: project.mapSettings.navigationPaddingY,
      mapOutlineEnabled: project.mapSettings.mapOutlineEnabled,
      mapOutlineWidth: project.mapSettings.mapOutlineWidth,
      mapOutlineColor: project.mapSettings.mapOutlineColor,
      accentColor: project.mapSettings.accentColor,
      zones: project.mapSettings.zones ? {
        ...publishedZoneSettings(project.mapSettings.zones, (assetId) => publishedAsset(assetId, resolveAssetUrl)),
        appearance: zoneAppearance(project.mapSettings.zones),
        typography: project.mapSettings.zones.typography ? {
          preset: project.mapSettings.zones.typography.preset,
          regular: publishedAsset(project.mapSettings.zones.typography.regularAssetId, resolveAssetUrl),
          bold: publishedAsset(project.mapSettings.zones.typography.boldAssetId, resolveAssetUrl),
          variable: project.mapSettings.zones.typography.variable,
        } : undefined,
      } : undefined,
      typography: project.mapSettings.typography ? {
        preset: project.mapSettings.typography.preset,
        regular: publishedAsset(project.mapSettings.typography.regularAssetId, resolveAssetUrl),
        bold: publishedAsset(project.mapSettings.typography.boldAssetId, resolveAssetUrl),
        variable: project.mapSettings.typography.variable,
      } : undefined,
    },
    defaultLocale: project.defaultLocale,
    enabledLocales: project.enabledLocales,
    categories: project.categories.map((category) => ({
      id: category.id,
      name: category.name,
      type: category.type,
      color: category.color,
      defaultIcon: publishedAsset(category.defaultIconAssetId, resolveAssetUrl),
      markerStyle: categoryMarkerStyle(category),
      iconScale: categoryIconScale(category),
      iconContentScale: categoryIconContentScale(category),
      iconBackgroundColor: categoryIconBackgroundColor(category),
      colorizeIcon: categoryColorizeIcon(category),
      outlineEnabled: categoryOutlineEnabled(category),
      outlineWidth: categoryOutlineWidth(category),
      outlineColor: categoryOutlineColor(category),
      shadowEnabled: categoryShadowEnabled(category),
      shadowBlur: categoryShadowBlur(category),
      shadowOpacity: categoryShadowOpacity(category),
      shadowColor: categoryShadowColor(category),
      ...(category.chipIconColor ? { chipIconColor: category.chipIconColor } : {}),
      ...(category.chipIconScale !== undefined && category.chipIconScale !== 1 ? { chipIconScale: category.chipIconScale } : {}),
      ...(category.showAtZoom !== undefined ? { showAtZoom: category.showAtZoom } : {}),
      visible: category.visible,
      sortOrder: category.sortOrder,
      translations: category.translations,
    })),
    items: project.items.map((item) => ({
      id: item.id,
      categoryId: item.categoryId,
      type: item.type,
      title: item.title,
      subtitle: item.type === 'animal' ? '' : item.subtitle,
      description: item.description,
      imageCredits: item.imageCredits,
      members: item.members?.map((member) => ({
        id: member.id, title: member.title, subtitle: item.type === 'animal' ? '' : member.subtitle,
        description: member.description, translations: member.translations,
        imageCredits: member.imageCredits,
        ...(member.coverFocusX ? { coverFocusX: member.coverFocusX } : {}),
        icon: publishedAsset(member.iconAssetId, resolveAssetUrl),
        colorOverride: member.colorOverride ?? null,
        markerOverrides: member.markerOverrides ?? (member.colorOverride ? { color: member.colorOverride } : null),
        image: publishedAsset(member.imageAssetIds?.[0] ?? member.imageAssetId, resolveAssetUrl),
        images: (member.imageAssetIds ?? (member.imageAssetId ? [member.imageAssetId] : []))
          .map((id) => publishedAsset(id, resolveAssetUrl)),
        facts: member.facts.map((fact) => ({ id: fact.id, label: fact.label, value: fact.value,
          icon: publishedAsset(fact.iconAssetId, resolveAssetUrl), translations: fact.translations })),
      })),
      icon: publishedAsset(item.iconAssetId, resolveAssetUrl),
      image: publishedAsset(item.imageAssetIds?.[0] ?? item.imageAssetId, resolveAssetUrl),
      images: (item.imageAssetIds?.length ? item.imageAssetIds : item.imageAssetId ? [item.imageAssetId] : [])
        .map((assetId) => publishedAsset(assetId, resolveAssetUrl))
        .filter((asset): asset is PublishedAsset => asset !== null),
      ...(item.coverFocusX ? { coverFocusX: item.coverFocusX } : {}),
      colorOverride: item.colorOverride ?? null,
      markerOverrides: item.markerOverrides ?? (item.colorOverride ? { color: item.colorOverride } : null),
      position: item.position,
      facts: item.facts.map((fact) => ({
        id: fact.id,
        label: fact.label,
        value: fact.value,
        icon: publishedAsset(fact.iconAssetId, resolveAssetUrl),
        translations: fact.translations,
      })),
      visible: item.visible,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      translations: item.type === 'animal' ? stripItemSubtitleTranslations(item.translations) : item.translations,
    })),
    events: project.events
      .filter((event) => eventLifecycleStatus(event, publishedClock) === 'upcoming')
      .map((event) => ({
      id: event.id,
      title: event.title,
      description: event.description,
      location: event.location,
      relatedItemId: event.relatedItemId ?? null,
      startDate: event.startDate,
      startTime: event.startTime,
      endTime: event.endTime ?? null,
      recurrence: event.recurrence,
      visible: event.visible,
      createdAt: event.createdAt,
      updatedAt: event.updatedAt,
      translations: event.translations,
      })),
  });
}

export const publicationSummary = (snapshot: Pick<PublishedZooMap, "projectId" | "version" | "publishedAt">): PublicationSummary =>
  ({ projectId: snapshot.projectId, version: snapshot.version, publishedAt: snapshot.publishedAt });

/** Ids of every asset a published snapshot of the project references (for copying media). */
export function publishedAssetIds(project: MapProject): string[] {
  const ids = new Set<string>();
  buildPublishedSnapshot(project, 1, new Date(0).toISOString(), (assetId) => {
    ids.add(assetId);
    return defaultAssetUrlResolver(assetId);
  });
  return [...ids];
}
