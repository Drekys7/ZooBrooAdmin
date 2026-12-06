import { z } from 'zod'
import { TypographySchema } from './typography'

const color = z.string().regex(/^#[0-9a-f]{6}$/i)
export const ZoneAppearanceSchema = z.object({
  textColor: color.default('#18201C'),
  backgroundColor: color.default('#FFFFFA'),
  borderColor: color.default('#34423B'),
  fontSize: z.number().finite().min(10).max(72).default(20),
  fontWeight: z.number().int().min(100).max(900).default(700),
  uppercase: z.boolean().optional(),
  borderWidth: z.number().finite().min(0).max(8).default(1),
  borderRadius: z.number().finite().min(0).max(32).default(2),
  paddingX: z.number().finite().min(2).max(40).default(10),
  paddingY: z.number().finite().min(2).max(30).default(4),
  maxWidth: z.number().finite().min(80).max(500).default(300),
})
// Keep old per-label appearance readable when importing existing projects.
export const ZoneSchema = ZoneAppearanceSchema.extend({
  id: z.string().min(1),
  title: z.string().max(160),
  translations: z.record(z.string(), z.string().max(160)).default({}),
  position: z.object({ x: z.number().finite().min(0).max(1), y: z.number().finite().min(0).max(1) }),
  visible: z.boolean().default(true),
})
const uniqueIds = (entries: readonly { id: string }[]) => new Set(entries.map(entry => entry.id)).size === entries.length
/** Published zone settings (public contract): one shared appearance and one zoom threshold. */
export const ZoneSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  threshold: z.number().finite().min(0.1).max(4).default(1),
  typography: TypographySchema.optional(),
  appearance: ZoneAppearanceSchema.optional(),
  labels: z.array(ZoneSchema).max(200).default([]).refine(uniqueIds, 'Duplicate zone IDs'),
})

/** Only the parts of the shared appearance a category or a single zone may change. */
export const ZoneAppearanceOverrideSchema = ZoneAppearanceSchema.pick({ textColor: true, backgroundColor: true, borderColor: true, fontSize: true }).partial()
export type ZoneAppearanceOverride = z.infer<typeof ZoneAppearanceOverrideSchema>

/**
 * Zone categories exist in the admin only for now. Their visibility is applied
 * when publishing; their appearance and hideAtZoom reach the visitor map later.
 */
export const ZoneCategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(80),
  visible: z.boolean().default(true),
  appearance: ZoneAppearanceOverrideSchema.optional(),
  /** Zoom (1 = whole map) up to which visitors see the zones of this category. Not used by the visitor map yet. */
  hideAtZoom: z.number().finite().min(1).max(4).optional(),
})
export const EditorZoneSchema = ZoneSchema.extend({
  categoryId: z.string().min(1).optional(),
  appearanceOverride: ZoneAppearanceOverrideSchema.optional(),
})
/** Zone settings of the admin: the published shape plus categories. */
export const EditorZoneSettingsSchema = ZoneSettingsSchema.extend({
  categories: z.array(ZoneCategorySchema).max(50).optional().refine(categories => !categories || uniqueIds(categories), 'Duplicate zone category IDs'),
  labels: z.array(EditorZoneSchema).max(200).default([]).refine(uniqueIds, 'Duplicate zone IDs'),
})
export type ZoneCategory = z.infer<typeof ZoneCategorySchema>
export type Zone = z.infer<typeof EditorZoneSchema>
export function zoneTitle(zone: Zone, locale: string, defaultLocale: string): string {
  return (locale !== defaultLocale ? zone.translations[locale]?.trim() : '') || zone.title || 'Unbenannte Zone'
}
export type ZoneSettings = z.infer<typeof EditorZoneSettingsSchema>
export type PublishedZoneSettings = z.infer<typeof ZoneSettingsSchema>
export const DEFAULT_ZONES: ZoneSettings = { enabled: true, threshold: 1, labels: [] }
export function zoneAppearance(settings: Pick<ZoneSettings, 'appearance' | 'labels'> | undefined) {
  return settings?.appearance ?? ZoneAppearanceSchema.parse(settings?.labels[0] ?? {})
}
export function zoneCategory(settings: ZoneSettings | undefined, zone: Zone): ZoneCategory | undefined {
  return zone.categoryId ? settings?.categories?.find(category => category.id === zone.categoryId) : undefined
}
/** Shared appearance, then the category, then the zone's own changes. */
export function effectiveZoneAppearance(settings: ZoneSettings | undefined, zone: Zone) {
  return { ...zoneAppearance(settings), ...zoneCategory(settings, zone)?.appearance, ...zone.appearanceOverride }
}
/** Visible for visitors: the zone itself and its category are switched on. */
export function zoneShown(settings: ZoneSettings | undefined, zone: Zone): boolean {
  return zone.visible && zoneCategory(settings, zone)?.visible !== false
}
export function showZones(settings: ZoneSettings | undefined, zoomScale: number): boolean {
  return Boolean(settings?.enabled && settings.labels.some(zone => zoneShown(settings, zone) && zone.title.trim()) && zoomScale <= settings.threshold)
}
/** The published shape: categories stay in the admin, a hidden category hides its zones. */
export function publishedZoneSettings(settings: ZoneSettings): PublishedZoneSettings {
  const { categories: _categories, labels, ...shared } = settings
  void _categories
  return {
    ...shared,
    labels: labels.map(({ categoryId: _categoryId, appearanceOverride: _override, ...zone }) => {
      void _categoryId; void _override
      return { ...zone, visible: zoneShown(settings, { ...zone, categoryId: _categoryId }) }
    }),
  }
}
