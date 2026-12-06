// Fills the running Firebase emulators (`npm run emulators`) with two test zoos and test users.
// Existing emulator accounts and Firestore data are replaced. Never points at a real project.
//
//   npm run emulators         (terminal 1)
//   npm run emulators:seed    (terminal 2)
//   npm run dev:firebase      -> http://127.0.0.1:5175

const PROJECT_ID = 'demo-zoobros'
const AUTH = 'http://127.0.0.1:9099'
const FIRESTORE = 'http://127.0.0.1:8080'
const API_KEY = 'demo-api-key'
// Test-only password for every seeded account (emulator data, not a real credential).
const PASSWORD = 'zoobroo-test-123'

const zoos = [
  { zooId: 'zoo-nord', name: 'Testzoo Nord', slug: 'testzoo-nord' },
  { zooId: 'zoo-sued', name: 'Testzoo Süd', slug: 'testzoo-sued' },
]

const users = [
  { email: 'owner@zoo-nord.test', memberships: { 'zoo-nord': 'owner' } },
  { email: 'editor@zoo-nord.test', memberships: { 'zoo-nord': 'editor' } },
  { email: 'viewer@zoo-nord.test', memberships: { 'zoo-nord': 'viewer' } },
  { email: 'owner@zoo-sued.test', memberships: { 'zoo-sued': 'owner' } },
  { email: 'multi@zoobroo.test', memberships: { 'zoo-nord': 'editor', 'zoo-sued': 'admin' } },
  { email: 'nozoo@zoobroo.test', memberships: {} },
  { email: 'platform@zoobroo.test', memberships: {}, claims: { platformAdmin: true } },
]

const ADMIN = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }

async function call(method, url, body, headers = ADMIN) {
  const response = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  if (!response.ok) throw new Error(`${method} ${url}: ${response.status} ${await response.text()}`)
  const text = await response.text()
  return text ? JSON.parse(text) : null
}

const fields = (values) => ({
  fields: Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { stringValue: String(value) }])),
})

async function main() {
  try {
    await fetch(`${AUTH}/`)
    await fetch(`${FIRESTORE}/`)
  } catch {
    throw new Error('Die Emulatoren laufen nicht. Bitte zuerst `npm run emulators` starten.')
  }

  await call('DELETE', `${AUTH}/emulator/v1/projects/${PROJECT_ID}/accounts`)
  await call('DELETE', `${FIRESTORE}/emulator/v1/projects/${PROJECT_ID}/databases/(default)/documents`)

  const documents = `${FIRESTORE}/v1/projects/${PROJECT_ID}/databases/(default)/documents`
  for (const zoo of zoos) {
    await call('PATCH', `${documents}/zoos/${zoo.zooId}`, fields({ name: zoo.name, slug: zoo.slug, subscriptionStatus: 'pilot' }))
    await call('PATCH', `${documents}/slugs/${zoo.slug}`, fields({ zooId: zoo.zooId }))
  }

  for (const user of users) {
    const account = await call('POST', `${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`,
      { email: user.email, password: PASSWORD, returnSecureToken: true }, { 'Content-Type': 'application/json' })
    if (user.claims) {
      await call('POST', `${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}/accounts:update`,
        { localId: account.localId, customAttributes: JSON.stringify(user.claims) })
    }
    for (const [zooId, role] of Object.entries(user.memberships)) {
      await call('PATCH', `${documents}/zoos/${zooId}/members/${account.localId}`, fields({ uid: account.localId, email: user.email, role }))
    }
  }

  console.log(`Emulator-Daten angelegt (${PROJECT_ID}): ${zoos.map((zoo) => zoo.name).join(', ')}`)
  for (const user of users) {
    const roles = Object.entries(user.memberships).map(([zooId, role]) => `${zooId}: ${role}`).join(', ') || (user.claims ? 'platformAdmin' : 'kein Zoo')
    console.log(`  ${user.email.padEnd(24)} ${roles}`)
  }
  console.log('Passwort für alle Testkonten: siehe PASSWORD in scripts/seed-emulators.mjs')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
