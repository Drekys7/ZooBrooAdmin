import { describe, expect, it, vi } from 'vitest'
import { suggestSlug, type AuthService, type InviteDescription, type MembershipRepository, type SessionUser, type ZooAdminService, type ZooMembership, type ZooRepositoryFactory } from '../application'
import { readFirebaseSettings } from '../infrastructure/firebase/firebase-settings'
import { LOCAL_ZOO_ID } from '../infrastructure'
import { createSessionStore, type SessionDependencies } from '../store/sessionStore'

const zooA: ZooMembership = { zooId: 'zoo-a', zooName: 'Zoo A', role: 'editor' }
const zooB: ZooMembership = { zooId: 'zoo-b', zooName: 'Zoo B', role: 'viewer' }
const user: SessionUser = { uid: 'u1', email: 'editor@zoo-a.test', platformAdmin: false }

const invitation: InviteDescription = { zooId: 'zoo-b', zooName: 'Zoo B', email: 'neu@zoo-b.test', role: 'editor', expiresAt: '2026-12-13T00:00:00.000Z', status: 'open' }

function fakeServices(list: ZooMembership[] | Error = [zooA], allZoos: ZooMembership[] = []) {
  let listener: ((value: SessionUser | null) => void) | null = null
  const auth: AuthService = {
    onUserChanged: (callback) => { listener = callback; callback(null); return () => { listener = null } },
    signIn: vi.fn(async () => { listener?.(user) }),
    signOut: vi.fn(async () => { listener?.(null) }),
    sendPasswordReset: vi.fn(async () => undefined),
  }
  const memberships: MembershipRepository = {
    listForUser: vi.fn(async () => { if (list instanceof Error) throw list; return list }),
    listAllZoos: vi.fn(async () => allZoos),
  }
  const admin: ZooAdminService = {
    createZoo: vi.fn(),
    createInvite: vi.fn(),
    describeInvite: vi.fn(async () => invitation),
    acceptInvite: vi.fn(async () => ({ zooId: 'zoo-b', zooName: 'Zoo B', email: 'neu@zoo-b.test', role: 'editor' as const, accountCreated: true })),
    listMembers: vi.fn(),
    listInvites: vi.fn(),
    revokeInvite: vi.fn(),
  }
  const repositories: ZooRepositoryFactory = { forZoo: vi.fn() }
  return { auth, memberships, admin, repositories, emit: (value: SessionUser | null) => listener?.(value) }
}

function inviteToken(token: string | null = null) {
  let current = token
  return { read: () => current, clear: vi.fn(() => { current = null }) }
}

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
    values,
  }
}

type SetupOptions = Partial<Omit<SessionDependencies, 'storage'>> & {
  services?: ReturnType<typeof fakeServices>
  storage?: ReturnType<typeof memoryStorage>
}

function setup(options: SetupOptions = {}) {
  const services = options.services ?? fakeServices()
  const storage = options.storage ?? memoryStorage()
  const reload = options.reload ?? vi.fn()
  const token = options.inviteToken ?? inviteToken()
  const store = createSessionStore({
    mode: options.mode ?? 'firebase',
    loadServices: options.loadServices ?? (async () => services),
    storage,
    reload,
    inviteToken: token,
  })
  return { store, services, storage, reload, token }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('session store', () => {
  it('opens the local zoo without sign-in in the local mode', async () => {
    const loadServices = vi.fn()
    const { store } = setup({ mode: 'local', loadServices })
    await store.getState().start()
    expect(store.getState()).toMatchObject({ status: 'ready', zoo: { zooId: LOCAL_ZOO_ID } })
    expect(loadServices).not.toHaveBeenCalled()
  })

  it('asks for sign-in and opens the only zoo of the user directly', async () => {
    const { store, services } = setup()
    await store.getState().start()
    expect(store.getState().status).toBe('signedOut')
    await store.getState().signIn('editor@zoo-a.test', 'secret')
    await settle()
    expect(services.memberships.listForUser).toHaveBeenCalledWith('u1')
    expect(store.getState()).toMatchObject({ status: 'ready', zoo: zooA, user })
  })

  it('lets the user choose between several zoos and remembers the choice', async () => {
    const { store, services, storage } = setup({ services: fakeServices([zooA, zooB]) })
    await store.getState().start()
    services.emit(user)
    await settle()
    expect(store.getState().status).toBe('choosingZoo')
    store.getState().selectZoo('zoo-x')
    expect(store.getState().status).toBe('choosingZoo')
    store.getState().selectZoo('zoo-b')
    expect(store.getState()).toMatchObject({ status: 'ready', zoo: zooB })
    expect(storage.getItem('zoobroo.selectedZooId')).toBe('zoo-b')
  })

  it('reopens the remembered zoo only while the user is still a member', async () => {
    const remembered = setup({ services: fakeServices([zooA, zooB]), storage: memoryStorage({ 'zoobroo.selectedZooId': 'zoo-b' }) })
    await remembered.store.getState().start()
    remembered.services.emit(user)
    await settle()
    expect(remembered.store.getState().zoo).toEqual(zooB)

    const removed = setup({ services: fakeServices([zooA, zooB]), storage: memoryStorage({ 'zoobroo.selectedZooId': 'zoo-old' }) })
    await removed.store.getState().start()
    removed.services.emit(user)
    await settle()
    expect(removed.store.getState().status).toBe('choosingZoo')
  })

  it('shows the zoo chooser with an empty list when the user has no zoo', async () => {
    const { store, services } = setup({ services: fakeServices([]) })
    await store.getState().start()
    services.emit(user)
    await settle()
    expect(store.getState()).toMatchObject({ status: 'choosingZoo', memberships: [], zoo: null })
  })

  it('reports errors while loading zoos or starting Firebase', async () => {
    const failing = setup({ services: fakeServices(new Error('offline')) })
    await failing.store.getState().start()
    failing.services.emit(user)
    await settle()
    expect(failing.store.getState()).toMatchObject({ status: 'error', error: 'Zoos konnten nicht geladen werden: offline' })

    const broken = setup({ loadServices: async () => { throw new Error('Firebase ist nicht konfiguriert') } })
    await broken.store.getState().start()
    expect(broken.store.getState()).toMatchObject({ status: 'error', error: 'Firebase ist nicht konfiguriert' })
  })

  it('opens another zoo of the list directly and ignores unknown or current zoos', async () => {
    const { store, services, storage, reload } = setup({ services: fakeServices([zooA, zooB]), storage: memoryStorage({ 'zoobroo.selectedZooId': 'zoo-a' }) })
    await store.getState().start()
    services.emit(user)
    await settle()
    store.getState().openZoo('zoo-a')
    store.getState().openZoo('zoo-x')
    expect(reload).not.toHaveBeenCalled()
    store.getState().openZoo('zoo-b')
    expect(storage.getItem('zoobroo.selectedZooId')).toBe('zoo-b')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('forgets the zoo and reloads on sign-out and zoo switch', async () => {
    const { store, services, storage, reload } = setup({ storage: memoryStorage({ 'zoobroo.selectedZooId': 'zoo-a' }) })
    await store.getState().start()
    services.emit(user)
    await settle()
    store.getState().switchZoo()
    expect(storage.values.has('zoobroo.selectedZooId')).toBe(false)
    expect(reload).toHaveBeenCalledTimes(1)
    storage.setItem('zoobroo.selectedZooId', 'zoo-a')
    await store.getState().signOut()
    expect(services.auth.signOut).toHaveBeenCalled()
    expect(storage.values.has('zoobroo.selectedZooId')).toBe(false)
    expect(reload).toHaveBeenCalledTimes(2)
  })
})

describe('platform administrators', () => {
  it('see their own zoos plus every other zoo as platform access and always choose', async () => {
    const platformUser: SessionUser = { uid: 'p1', email: 'platform@zoobroo.test', platformAdmin: true }
    const services = fakeServices([zooA], [{ ...zooA, role: 'viewer', viaPlatform: true }, { zooId: 'zoo-c', zooName: 'Alpha Zoo', role: 'viewer', viaPlatform: true }])
    const { store } = setup({ services })
    await store.getState().start()
    services.emit(platformUser)
    await settle()
    expect(store.getState().status).toBe('choosingZoo')
    expect(store.getState().memberships).toEqual([{ zooId: 'zoo-c', zooName: 'Alpha Zoo', role: 'viewer', viaPlatform: true }, zooA])
  })

  it('does not ask ordinary users for all zoos', async () => {
    const { store, services } = setup()
    await store.getState().start()
    services.emit(user)
    await settle()
    expect(services.memberships.listAllZoos).not.toHaveBeenCalled()
  })
})

describe('invitations', () => {
  it('opens the invitation instead of the sign-in and creates the account', async () => {
    const { store, services, storage, reload, token } = setup({ inviteToken: inviteToken('t'.repeat(43)) })
    await store.getState().start()
    await settle()
    expect(store.getState()).toMatchObject({ status: 'invite', invite: { token: 't'.repeat(43), description: invitation } })
    await store.getState().acceptInvite('neues-passwort')
    expect(services.admin.acceptInvite).toHaveBeenCalledWith({ token: 't'.repeat(43), password: 'neues-passwort' })
    expect(services.auth.signIn).toHaveBeenCalledWith('neu@zoo-b.test', 'neues-passwort')
    expect(storage.getItem('zoobroo.selectedZooId')).toBe('zoo-b')
    expect(token.clear).toHaveBeenCalled()
    expect(reload).toHaveBeenCalled()
  })

  it('stays on the invitation after signing in and accepts without a password', async () => {
    const { store, services } = setup({ inviteToken: inviteToken('t'.repeat(43)) })
    await store.getState().start()
    await settle()
    await store.getState().signIn('neu@zoo-b.test', 'altes-passwort')
    expect(store.getState()).toMatchObject({ status: 'invite', user })
    await store.getState().acceptInvite()
    expect(services.admin.acceptInvite).toHaveBeenCalledWith({ token: 't'.repeat(43), password: undefined })
    expect(services.auth.signIn).toHaveBeenCalledTimes(1)
  })

  it('shows an invalid invitation and leaves it on request', async () => {
    const services = fakeServices()
    services.admin.describeInvite = vi.fn(async () => { throw new Error('Diese Einladung ist ungültig.') })
    const { store, token, reload } = setup({ services, inviteToken: inviteToken('x'.repeat(43)) })
    await store.getState().start()
    await settle()
    expect(store.getState().invite).toMatchObject({ description: null, error: 'Diese Einladung ist ungültig.' })
    store.getState().dismissInvite()
    expect(token.clear).toHaveBeenCalled()
    expect(reload).toHaveBeenCalled()
  })
})

describe('suggestSlug', () => {
  it('turns zoo names into ids and addresses', () => {
    expect(suggestSlug('Zoo Osnabrück')).toBe('zoo-osnabrueck')
    expect(suggestSlug('  Tierpark Görlitz-Zgorzelec! ')).toBe('tierpark-goerlitz-zgorzelec')
    expect(suggestSlug('Zoo Straße & Café')).toBe('zoo-strasse-cafe')
    expect(suggestSlug('x'.repeat(80))).toHaveLength(63)
  })
})

describe('Firebase settings', () => {
  it('uses the demo project with the emulators', () => {
    expect(readFirebaseSettings({ VITE_FIREBASE_EMULATORS: 'true' })).toMatchObject({
      projectId: 'demo-zoobros', apiKey: 'demo-api-key', storageBucket: 'demo-zoobros.appspot.com', useEmulators: true,
    })
  })

  it('reads a real project configuration', () => {
    expect(readFirebaseSettings({ VITE_FIREBASE_PROJECT_ID: 'zoobros-dev', VITE_FIREBASE_API_KEY: 'key', VITE_FIREBASE_APP_ID: 'app' })).toEqual({
      projectId: 'zoobros-dev', apiKey: 'key', appId: 'app', authDomain: 'zoobros-dev.firebaseapp.com',
      storageBucket: 'zoobros-dev.firebasestorage.app', useEmulators: false,
    })
  })

  it('refuses to start without configuration outside the emulators', () => {
    expect(() => readFirebaseSettings({})).toThrow('Firebase ist nicht konfiguriert')
  })
})
