import { create } from 'zustand'
import { mergePlatformZoos, type AuthService, type InviteDescription, type MembershipRepository, type SessionUser, type ZooAdminService, type ZooMembership, type ZooRepositoryFactory } from '../application'
import { backendMode, createSessionServices, LOCAL_ZOO_ID, type BackendMode, type SessionServices } from '../infrastructure'

export type SessionStatus = 'starting' | 'signedOut' | 'loadingZoos' | 'choosingZoo' | 'ready' | 'invite' | 'error'

/** Invitation opened via ?invite=<token>. */
export type InviteState = { token: string; description: InviteDescription | null; error: string | null }

export type SessionState = {
  mode: BackendMode
  status: SessionStatus
  user: SessionUser | null
  memberships: ZooMembership[]
  zoo: ZooMembership | null
  invite: InviteState | null
  /** Platform functions (create zoos, invitations); null in the local mode. */
  zooAdmin: ZooAdminService | null
  /** Firebase repositories of the zoos; null in the local mode (the editor uses IndexedDB). */
  repositories: ZooRepositoryFactory | null
  error: string | null
  start: () => Promise<void>
  signIn: (email: string, password: string) => Promise<void>
  sendPasswordReset: (email: string) => Promise<void>
  signOut: () => Promise<void>
  selectZoo: (zooId: string) => void
  switchZoo: () => void
  /** Opens another zoo of the list directly (full reload, like switchZoo). */
  openZoo: (zooId: string) => void
  /** Accepts the open invitation; a new account needs the password chosen on the invitation page. */
  acceptInvite: (password?: string) => Promise<void>
  dismissInvite: () => void
}

export type SessionDependencies = {
  mode: BackendMode
  loadServices: () => Promise<SessionServices>
  /** Remembers the chosen zoo for this browser tab. */
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  /** The editor store is a module singleton; a full reload is the safe way to open another zoo. */
  reload: () => void
  /** Reads and removes the invitation token of the current address. */
  inviteToken: { read: () => string | null; clear: () => void }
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
        const own = await memberships!.listForUser(user.uid)
        const list = user.platformAdmin ? mergePlatformZoos(own, await memberships!.listAllZoos()) : own
        if (current !== loadId) return
        const remembered = list.find((entry) => entry.zooId === dependencies.storage.getItem(SELECTED_ZOO_KEY))
        const zoo = remembered ?? (list.length === 1 && !user.platformAdmin ? list[0] : null)
        set({ memberships: list, zoo, status: zoo ? 'ready' : 'choosingZoo' })
      } catch (error) {
        if (current !== loadId) return
        set({ status: 'error', error: `Zoos konnten nicht geladen werden: ${message(error, 'Unbekannter Fehler')}` })
      }
    }

    const loadInvite = async (token: string) => {
      set({ status: 'invite', invite: { token, description: null, error: null } })
      try {
        const description = await get().zooAdmin!.describeInvite(token)
        set({ invite: { token, description, error: null } })
      } catch (error) {
        set({ invite: { token, description: null, error: message(error, 'Die Einladung konnte nicht geladen werden.') } })
      }
    }

    return {
      mode: dependencies.mode,
      status: 'starting',
      user: null,
      memberships: [],
      zoo: null,
      invite: null,
      zooAdmin: null,
      repositories: null,
      error: null,

      start: async () => {
        if (started) return
        started = true
        if (dependencies.mode === 'local') {
          dependencies.inviteToken.clear()
          set({ status: 'ready', memberships: [LOCAL_MEMBERSHIP], zoo: LOCAL_MEMBERSHIP })
          return
        }
        try {
          const services = await dependencies.loadServices()
          auth = services.auth
          memberships = services.memberships
          set({ zooAdmin: services.admin, repositories: services.repositories })
          const token = dependencies.inviteToken.read()
          auth.onUserChanged((user) => {
            if (get().invite) return set({ user })
            if (user) {
              if (get().user?.uid === user.uid && get().status !== 'error') return set({ user })
              void loadZoos(user)
            } else {
              loadId++
              set({ status: 'signedOut', user: null, memberships: [], zoo: null })
            }
          })
          if (token) void loadInvite(token)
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

      openZoo: (zooId) => {
        if (zooId === get().zoo?.zooId || !get().memberships.some((entry) => entry.zooId === zooId)) return
        dependencies.storage.setItem(SELECTED_ZOO_KEY, zooId)
        dependencies.reload()
      },

      acceptInvite: async (password) => {
        const { invite, zooAdmin, user } = get()
        if (!invite || !zooAdmin) throw new Error('Keine Einladung geöffnet.')
        const result = await zooAdmin.acceptInvite({ token: invite.token, password: user ? undefined : password })
        if (!user && password) await requireAuth().signIn(result.email, password)
        dependencies.storage.setItem(SELECTED_ZOO_KEY, result.zooId)
        dependencies.inviteToken.clear()
        dependencies.reload()
      },

      dismissInvite: () => {
        dependencies.inviteToken.clear()
        dependencies.reload()
      },
    }
  })
}

const INVITE_PARAMETER = 'invite'

export const useSessionStore = createSessionStore({
  mode: backendMode(),
  loadServices: () => createSessionServices(),
  storage: window.sessionStorage,
  reload: () => window.location.reload(),
  inviteToken: {
    read: () => new URLSearchParams(window.location.search).get(INVITE_PARAMETER),
    clear: () => {
      const url = new URL(window.location.href)
      if (!url.searchParams.has(INVITE_PARAMETER)) return
      url.searchParams.delete(INVITE_PARAMETER)
      window.history.replaceState(null, '', url)
    },
  },
})
