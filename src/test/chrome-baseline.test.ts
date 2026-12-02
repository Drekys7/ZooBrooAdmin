import {readFileSync} from 'node:fs'
import {expect, it} from 'vitest'
import {StartupTemplateSchema} from '../application/startup-template'
import {TEST_RELEASE_REVISION} from '../infrastructure/test-release-reset'

it('ships the approved September 24 export plus the zoo profile as the default for everyone', () => {
  const exported = JSON.parse(readFileSync('prepared-assets/baselines/approved-2026-09-24.json', 'utf8'))
  const {fontFiles, updatedAt: _approvedAt, ...project} = exported
  const template = StartupTemplateSchema.parse(JSON.parse(readFileSync('public/startup-template.json', 'utf8')))
  // The zoo profile was added on top of the approved baseline on 2026-12-02; everything else stays identical.
  const {profile, updatedAt: _savedAt, ...content} = template.project
  expect(fontFiles).toEqual([])
  expect(content).toEqual(project)
  expect(profile).toMatchObject({name: 'Naturwelten Zoo', mainEntranceItemId: 'map128-entrance'})
  expect(template.project.items).toHaveLength(41)
  expect(template.project.items.flatMap(item => item.members ?? [])).toHaveLength(14)
  expect(TEST_RELEASE_REVISION).toBe('2026-09-24-approved-baseline-v1')
})
