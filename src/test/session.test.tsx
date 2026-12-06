import { describe, expect, it, vi } from 'vitest'
import type { AuthService, MembershipRepository, SessionUser, ZooMembership } from '../application'
import { readFirebaseSettings } from '../infrastructure/firebase/firebase-settings'
import { LOCAL_ZOO_ID } from '../infrastructure'
import { createSessionStore, type SessionDependencies } from '../store/sessionStore'

const zooA: ZooMembership = { zooId: 'zoo-a', zooName: 'Zoo A', role: 'editor' }
const zooB: ZooMembership = { zooId: 'zoo-b', zooName: 'Zoo B', role: 'viewer' }
const user: SessionUser = { uid: 'u1', email: 'editor@zoo-a.test', platformAdmin: false }

function fakeServices(list: ZooMembership[] | Error = [zooA]) {
  let listener: ((value: SessionUser | null) => void) | null = null
  const auth: AuthService = {
    onUserChanged: (callback) => { listener = callback; callback(null); return () => { listener = null } },
    signIn: vi.fn(async () => { listener?.(user) }),
    signOut: vi.fn(async () => { listener?.(null) }),
    sendPasswordReset: vi.fn(async () => undefined),
  }
  const memberships: MembershipRepository = {
    listForUser: vi.fn(async () => { if (list instanceof Error) throw list; return list }),
  }
  return { auth, memberships, emit: (value: SessionUser | null) => listener?.(value) }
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
  const store = createSessionStore({
    mode: options.mode ?? 'firebase',
    loadServices: options.loadServices ?? (async () => services),
    storage,
    reload,
  })
  return { store, services, storage, reload }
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
