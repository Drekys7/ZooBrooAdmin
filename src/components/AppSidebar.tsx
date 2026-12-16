import { useState, type ComponentType } from 'react'
import { Building2, CalendarDays, Check, ChevronsUpDown, FileText, Images, Layers, LogOut, MapPin, PanelLeftClose, PanelLeftOpen, Plus, SlidersHorizontal, Users } from 'lucide-react'
import { membershipLabel } from '../application'
import { useSessionStore } from '../store/sessionStore'
import { SECTION_LABELS, useTeamZoo, type AppSection } from './app-sections'
import './app-shell.css'

const EXPANDED_KEY = 'zoobroo.sidebarExpanded'

type NavIcon = ComponentType<{ size?: number; strokeWidth?: number; 'aria-hidden'?: boolean }>
const GROUPS: Array<{ title: string; sections: Array<{ id: AppSection; icon: NavIcon }> }> = [
  { title: 'Karte', sections: [{ id: 'points', icon: MapPin }, { id: 'zones', icon: Layers }] },
  { title: 'Inhalte', sections: [{ id: 'texts', icon: FileText }, { id: 'events', icon: CalendarDays }, { id: 'assets', icon: Images }] },
  { title: 'Zoo', sections: [{ id: 'profile', icon: Building2 }, { id: 'team', icon: Users }, { id: 'settings', icon: SlidersHorizontal }] },
]

function readExpanded() {
  try { return window.localStorage.getItem(EXPANDED_KEY) === 'true' } catch { return false }
}

interface AppSidebarProps {
  section: AppSection
  onSection: (section: AppSection) => void
  counts?: Partial<Record<AppSection, number>>
  /** Shown instead of the zoo membership in the local mode. */
  localZooName: string
}

/**
 * Main navigation of the admin. Collapsed to an icon rail by default (names as
 * tooltips); the expanded state is remembered in this browser.
 */
export function AppSidebar({ section, onSection, counts = {}, localZooName }: AppSidebarProps) {
  const mode = useSessionStore((state) => state.mode)
  const zoo = useSessionStore((state) => state.zoo)
  const user = useSessionStore((state) => state.user)
  const memberships = useSessionStore((state) => state.memberships)
  const switchZoo = useSessionStore((state) => state.switchZoo)
  const openZoo = useSessionStore((state) => state.openZoo)
  const signOut = useSessionStore((state) => state.signOut)
  const teamZoo = useTeamZoo()
  const [expanded, setExpanded] = useState(readExpanded)
  const [zooMenuOpen, setZooMenuOpen] = useState(false)
  const firebase = mode === 'firebase' && Boolean(zoo)
  const zooName = firebase && zoo ? zoo.zooName : localZooName
  const zooDetail = firebase && zoo ? membershipLabel(zoo) : 'Lokale Datenbank'
  const canSwitch = firebase && (memberships.length > 1 || Boolean(user?.platformAdmin))

  const toggleExpanded = () => {
    const next = !expanded
    setExpanded(next)
    try { window.localStorage.setItem(EXPANDED_KEY, String(next)) } catch { /* private mode: keep it for this visit */ }
  }

  return (
    <aside className={`app-sidebar${expanded ? '' : ' is-collapsed'}`} aria-label="Hauptnavigation">
      {canSwitch ? (
        <button type="button" className={`app-sidebar__zoo is-switchable${zooMenuOpen ? ' is-open' : ''}`} onClick={() => setZooMenuOpen((open) => !open)} aria-expanded={zooMenuOpen} aria-haspopup="menu" aria-label={`${zooName} · ${zooDetail} · Zoo wechseln`}>
          <span className="app-sidebar__logo"><img src="/zooweb/icons/paw.png" alt="" /></span>
          <span className="app-sidebar__label app-sidebar__zoo-text"><strong>{zooName}</strong><small>{zooDetail}</small></span>
          <ChevronsUpDown className="app-sidebar__label" size={15} aria-hidden />
          <span className="app-sidebar__tip" aria-hidden>{zooName} · Zoo wechseln</span>
        </button>
      ) : (
        <div className="app-sidebar__zoo" title={`${zooName} · ${zooDetail}`}>
          <span className="app-sidebar__logo"><img src="/zooweb/icons/paw.png" alt="" /></span>
          <span className="app-sidebar__label app-sidebar__zoo-text"><strong>{zooName}</strong><small>{zooDetail}</small></span>
          <span className="app-sidebar__tip" aria-hidden>{zooName}</span>
        </div>
      )}
      {zooMenuOpen && canSwitch && <>
        <div className="app-sidebar__scrim" onMouseDown={() => setZooMenuOpen(false)} />
        <div className="zoo-menu" role="menu" aria-label="Zoo wechseln">
          <span className="zoo-menu__title">Zoo wechseln</span>
          <div className="zoo-menu__list">
            {memberships.map((entry) => {
              const current = entry.zooId === zoo?.zooId
              return (
                <button key={entry.zooId} type="button" role="menuitemradio" aria-checked={current} className={`zoo-menu__zoo${current ? ' is-current' : ''}`} onClick={() => { if (current) setZooMenuOpen(false); else openZoo(entry.zooId) }}>
                  <span className="zoo-menu__initial" aria-hidden>{entry.zooName.charAt(0).toUpperCase()}</span>
                  <span className="zoo-menu__text"><strong>{entry.zooName}</strong><small>{membershipLabel(entry)}</small></span>
                  {current && <Check size={16} aria-hidden />}
                </button>
              )
            })}
          </div>
          {user?.platformAdmin && <button type="button" role="menuitem" className="zoo-menu__create" onClick={switchZoo}><Plus size={16} aria-hidden />Neuen Zoo anlegen</button>}
        </div>
      </>}

      <nav className="app-sidebar__nav">
        {GROUPS.map((group) => {
          const sections = group.sections.filter((entry) => entry.id !== 'team' || teamZoo)
          return (
            <div key={group.title} className="app-sidebar__group">
              <span className="app-sidebar__group-title app-sidebar__label">{group.title}</span>
              {sections.map(({ id, icon: Icon }) => (
                <button key={id} type="button" className={`app-sidebar__item${section === id ? ' is-active' : ''}`} aria-current={section === id ? 'page' : undefined} aria-label={SECTION_LABELS[id]} onClick={() => onSection(id)}>
                  <Icon size={18} strokeWidth={1.9} aria-hidden />
                  <span className="app-sidebar__label">{SECTION_LABELS[id]}</span>
                  {counts[id] !== undefined && <span className="app-sidebar__count">{counts[id]}</span>}
                  <span className="app-sidebar__tip" aria-hidden>{SECTION_LABELS[id]}</span>
                </button>
              ))}
            </div>
          )
        })}
      </nav>

      <button type="button" className="app-sidebar__item app-sidebar__toggle" onClick={toggleExpanded} aria-expanded={expanded} aria-label={expanded ? 'Menü einklappen' : 'Menü ausklappen'}>
        {expanded ? <PanelLeftClose size={18} strokeWidth={1.9} aria-hidden /> : <PanelLeftOpen size={18} strokeWidth={1.9} aria-hidden />}
        <span className="app-sidebar__label">Menü einklappen</span>
        <span className="app-sidebar__tip" aria-hidden>Menü ausklappen</span>
      </button>

      {firebase && (
        <div className="app-sidebar__account">
          <span className="app-sidebar__avatar" aria-hidden>{(user?.email ?? '?').charAt(0).toUpperCase()}</span>
          <span className="app-sidebar__label app-sidebar__account-text"><strong>{user?.email}</strong><small>{user?.platformAdmin ? 'Plattform-Admin' : zooDetail}</small></span>
          <button type="button" className="app-sidebar__item app-sidebar__signout" onClick={() => void signOut()} aria-label="Abmelden" title="Abmelden"><LogOut size={17} aria-hidden /></button>
        </div>
      )}
    </aside>
  )
}
