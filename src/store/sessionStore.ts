import { create } from 'zustand'
import type { AuthService, MembershipRepository, SessionUser, ZooMembership } from '../application'
import { backendMode, createSessionServices, LOCAL_ZOO_ID, type BackendMode, type SessionServices } from '../infrastructure'

export type SessionStatus = 'starting' | 'signedOut' | 'loadingZoos' | 'choosingZoo' | 'ready' | 'error'

export type SessionState = {
  mode: BackendMode
  status: SessionStatus
  user: SessionUser | null
  memberships: ZooMembership[]
  zoo: ZooMembership | null
  error: string | null
  start: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  sendPasswordReset: (email: string) => Promise<void>
  signOut: () => Promise<void>
  selectZoo: (zooId: string) => void
  switchZoo: () => void
}

export type SessionDependencies = {
  mode: BackendMode
  loadServices: () => Promise<SessionServices>
  /** Remembers the chosen zoo for this browser tab. */
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  /** The editor store is a module singleton; a full reload is the safe way to open another zoo. */
  reload: () => void
}

const SELECTED_ZOO_KEY = 'zoobroo.selectedZooId'
const LOCAL_MEMBERSHIP: ZooMembership = { zooId: LOCAL_ZOO_ID, zooName: 'Lokaler Zoo', role: 'owner' }

function message(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback
}

export function createSessionStore(dependencies: SessionDependencies) {
  let auth: AuthService | null = null
  let memberships: MembershipRepository | null = null
  let started = false
  let loadId = 0

  return create<SessionState>((set, get) => {
    const requireAuth = () => {
      if (!auth) throw new Error('Die Anmeldung ist noch nicht bereit.')
      return auth
    }

    const loadZoos = async (user: SessionUser) => {
      const current = ++loadId
      set({ status: 'loadingZoos', user, memberships: [], zoo: null, error: null })
      try {
        const list = await memberships!.listForUser(user.uid)
        if (current !== loadId) return
        const remembered = list.find((entry) => entry.zooId === dependencies.storage.getItem(SELECTED_ZOO_KEY))
        const zoo = remembered ?? (list.length === 1 ? list[0] : null)
        set({ memberships: list, zoo, status: zoo ? 'ready' : 'choosingZoo' })
      } catch (error) {
        if (current !== loadId) return
        set({ status: 'error', error: `Zoos konnten nicht geladen werden: ${message(error, 'Unbekannter Fehler')}` })
      }
    }

    return {
      mode: dependencies.mode,
      status: 'starting',
      user: null,
      memberships: [],
      zoo: null,
      error: null,

      start: async () => {
        if (started) return
        started = true
        if (dependencies.mode === 'local') {
          set({ status: 'ready', memberships: [LOCAL_MEMBERSHIP], zoo: LOCAL_MEMBERSHIP })
          return
        }
        try {
          const services = await dependencies.loadServices()
          auth = services.auth
          memberships = services.memberships
          auth.onUserChanged((user) => {
            if (user) {
              if (get().user?.uid === user.uid && get().status !== 'error') return set({ user })
              void loadZoos(user)
            } else {
              loadId++
              set({ status: 'signedOut', user: null, memberships: [], zoo: null })
            }
          })
        } catch (error) {
          started = false
          set({ status: 'error', error: message(error, 'Firebase konnte nicht gestartet werden.') })
        }
      },

      signIn: async (email, password) => {
        await requireAuth().signIn(email, password)
      },

      sendPasswordReset: async (email) => {
        await requireAuth().sendPasswordReset(email)
      },

      signOut: async () => {
        dependencies.storage.removeItem(SELECTED_ZOO_KEY)
        if (auth) await auth.signOut()
        dependencies.reload()
      },

      selectZoo: (zooId) => {
        const zoo = get().memberships.find((entry) => entry.zooId === zooId)
        if (!zoo) return
        dependencies.storage.setItem(SELECTED_ZOO_KEY, zoo.zooId)
        set({ zoo, status: 'ready' })
      },

      switchZoo: () => {
        dependencies.storage.removeItem(SELECTED_ZOO_KEY)
        dependencies.reload()
      },
    }
  })
}

export const useSessionStore = createSessionStore({
  mode: backendMode(),
  loadServices: () => createSessionServices(),
  storage: window.sessionStorage,
  reload: () => window.location.reload(),
})
