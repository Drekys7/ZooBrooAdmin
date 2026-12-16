import { canManageTeam, publicMapUrl, type ZooMembership } from '../application'
import { useSessionStore } from '../store/sessionStore'

export type AppSection = 'points' | 'zones' | 'texts' | 'events' | 'assets' | 'profile' | 'team' | 'settings'

export const SECTION_LABELS: Record<AppSection, string> = {
  points: 'Kartenpunkte',
  zones: 'Zonen',
  texts: 'Texte',
  events: 'Veranstaltungen',
  assets: 'Ressourcen',
  profile: 'Zooprofil',
  team: 'Team',
  settings: 'Einstellungen',
}

/** The open zoo when the signed-in person may manage its team (Firebase mode only). */
export function useTeamZoo(): ZooMembership | null {
  const mode = useSessionStore((state) => state.mode)
  const zoo = useSessionStore((state) => state.zoo)
  const user = useSessionStore((state) => state.user)
  if (mode !== 'firebase' || !zoo) return null
  return user?.platformAdmin || (!zoo.viaPlatform && canManageTeam(zoo.role)) ? zoo : null
}

/** Public visitor map address of the open zoo; null in local mode or without a configured map site. */
export function usePublicMapUrl(): string | null {
  const mode = useSessionStore((state) => state.mode)
  const slug = useSessionStore((state) => state.zoo?.slug)
  return mode === 'firebase' ? publicMapUrl(import.meta.env.VITE_PUBLIC_MAP_URL, slug) : null
}
