import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '../store/sessionStore'
import { AppSidebar } from './AppSidebar'

const signOut = vi.fn(async () => undefined)
const switchZoo = vi.fn()

beforeEach(() => {
  window.localStorage.clear()
  signOut.mockClear(); switchZoo.mockClear()
  useSessionStore.setState({ mode: 'local', status: 'ready', user: null, memberships: [], zoo: null, signOut, switchZoo })
})

afterEach(cleanup)

const renderSidebar = (onSection = vi.fn()) => render(<AppSidebar section="points" onSection={onSection} localZooName="Naturwelten Zoo" counts={{ points: 12, zones: 4 }} />)

describe('AppSidebar', () => {
  it('starts as an icon rail and remembers the expanded state', () => {
    const { container, unmount } = renderSidebar()
    expect(container.querySelector('.app-sidebar')).toHaveClass('is-collapsed')
    fireEvent.click(screen.getByRole('button', { name: 'Menü ausklappen' }))
    expect(container.querySelector('.app-sidebar')).not.toHaveClass('is-collapsed')
    expect(window.localStorage.getItem('zoobroo.sidebarExpanded')).toBe('true')
    unmount()
    const again = renderSidebar()
    expect(again.container.querySelector('.app-sidebar')).not.toHaveClass('is-collapsed')
  })

  it('switches sections and marks the open one', () => {
    const onSection = vi.fn()
    renderSidebar(onSection)
    expect(screen.getByRole('button', { name: 'Kartenpunkte' })).toHaveAttribute('aria-current', 'page')
    fireEvent.click(screen.getByRole('button', { name: 'Einstellungen' }))
    expect(onSection).toHaveBeenCalledWith('settings')
  })

  it('shows the local zoo without team and sign-out in the local mode', () => {
    renderSidebar()
    expect(screen.getByRole('button', { name: 'Naturwelten Zoo · Lokale Datenbank' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Team' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Abmelden' })).toBeNull()
  })

  it('offers team, zoo switch and sign-out to owners in the Firebase mode', () => {
    useSessionStore.setState({
      mode: 'firebase',
      user: { uid: 'u1', email: 'owner@zoo-a.test', platformAdmin: false },
      zoo: { zooId: 'zoo-a', zooName: 'Zoo A', role: 'owner' },
      memberships: [{ zooId: 'zoo-a', zooName: 'Zoo A', role: 'owner' }, { zooId: 'zoo-b', zooName: 'Zoo B', role: 'editor' }],
    })
    renderSidebar()
    expect(screen.getByRole('button', { name: 'Team' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Zoo A · Inhaber' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Anderen Zoo öffnen' }))
    expect(switchZoo).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Abmelden' }))
    expect(signOut).toHaveBeenCalled()
  })

  it('hides the team for editors', () => {
    useSessionStore.setState({
      mode: 'firebase',
      user: { uid: 'u2', email: 'editor@zoo-a.test', platformAdmin: false },
      zoo: { zooId: 'zoo-a', zooName: 'Zoo A', role: 'editor' },
      memberships: [{ zooId: 'zoo-a', zooName: 'Zoo A', role: 'editor' }],
    })
    renderSidebar()
    expect(screen.queryByRole('button', { name: 'Team' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Zoo A · Bearbeiter' }))
    expect(screen.queryByRole('menuitem')).toBeNull()
  })
})
