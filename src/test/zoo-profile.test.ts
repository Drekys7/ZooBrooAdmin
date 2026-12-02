import { describe, expect, it } from 'vitest'
import { buildPublishedSnapshot, createCategory, createItem, deleteCategory, deleteItem, setBackground, updateProfile } from '../application'
import { createEmptyProject, localizeProfile, projectProfile, validatePublishedZooMap } from '../domain'

const now = '2026-12-02T10:00:00.000Z'

function project() {
  let value = createEmptyProject({ id: 'zoo', title: 'Testzoo', now })
  value = createCategory(value, { id: 'entrances', name: 'Eingänge', type: 'entrance', color: '#5D6F7B', defaultIconAssetId: null, visible: true, now })
  value = createItem(value, { id: 'gate', categoryId: 'entrances', title: 'Haupteingang', position: { x: .5, y: .8 }, now })
  return setBackground(value, { assetId: 'map', width: 100, height: 100, now })
}

describe('zoo profile', () => {
  it('falls back to the project title for older data', () => {
    expect(projectProfile(project())).toEqual({ name: 'Testzoo' })
  })

  it('stores profile data and treats empty optional fields as removed', () => {
    let value = updateProfile(project(), { patch: { name: 'Zoo Beispiel', websiteUrl: 'https://zoo.example', phone: '0541 1', mainEntranceItemId: 'gate', logoAssetId: 'logo' }, now })
    value = updateProfile(value, { patch: { phone: '', websiteUrl: '' }, now })
    expect(value.profile).toEqual({ name: 'Zoo Beispiel', mainEntranceItemId: 'gate', logoAssetId: 'logo' })
  })

  it('rejects invalid links and unknown entrance points', () => {
    expect(() => updateProfile(project(), { patch: { websiteUrl: 'http://zoo.example' } })).toThrow()
    expect(() => updateProfile(project(), { patch: { email: 'kein-mail' } })).toThrow()
    expect(() => updateProfile(project(), { patch: { mainEntranceItemId: 'missing' } })).toThrow('Item not found')
  })

  it('clears the main entrance when its point or category is deleted', () => {
    const value = updateProfile(project(), { patch: { mainEntranceItemId: 'gate' }, now })
    expect(deleteItem(value, { itemId: 'gate', now }).profile?.mainEntranceItemId).toBeNull()
    expect(deleteCategory(value, { categoryId: 'entrances', now }).profile?.mainEntranceItemId).toBeNull()
  })

  it('localizes name and opening hours with fallback to the default language', () => {
    const profile = { name: 'Zoo', openingHours: 'Täglich 9–18 Uhr', translations: { de: { name: 'Zoo', openingHours: 'Täglich 9–18 Uhr' }, en: { name: 'The Zoo' } } }
    expect(localizeProfile(profile, 'en', 'de')).toMatchObject({ name: 'The Zoo', openingHours: 'Täglich 9–18 Uhr' })
  })

  it('publishes the profile with a resolved logo asset', () => {
    const value = updateProfile(project(), { patch: { name: 'Zoo Beispiel', logoAssetId: 'logo', imprintUrl: 'https://zoo.example/impressum', mainEntranceItemId: 'gate' }, now })
    const snapshot = buildPublishedSnapshot(value, 1, now, (id) => `assets/${id}`)
    expect(snapshot.profile).toEqual({ name: 'Zoo Beispiel', logo: { assetId: 'logo', url: 'assets/logo' }, imprintUrl: 'https://zoo.example/impressum', mainEntranceItemId: 'gate' })
    expect(validatePublishedZooMap(snapshot).profile?.name).toBe('Zoo Beispiel')
  })

  it('keeps snapshots without a profile valid', () => {
    const { profile: _profile, ...legacy } = buildPublishedSnapshot(project(), 1, now)
    void _profile
    expect(validatePublishedZooMap(legacy).profile).toBeUndefined()
  })
})
