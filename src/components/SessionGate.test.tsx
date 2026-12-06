import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSessionStore } from '../store/sessionStore'
import { SessionGate, SessionMenu } from './SessionGate'

const signIn = vi.fn()
const sendPasswordReset = vi.fn()
const selectZoo = vi.fn()
const start = vi.fn(async () => undefined)

beforeEach(() => {
  signIn.mockReset(); sendPasswordReset.mockReset(); selectZoo.mockReset()
  useSessionStore.setState({ mode: 'firebase', status: 'signedOut', user: null, memberships: [], zoo: null, error: null, signIn, sendPasswordReset, selectZoo, start })
})

afterEach(cleanup)

const editor = () => <div>Editor geöffnet</div>

describe('SessionGate', () => {
  it('signs in with e-mail and password and shows German errors', async () => {
    signIn.mockRejectedValueOnce(new Error('E-Mail-Adresse oder Passwort ist falsch.'))
    render(<SessionGate>{editor}</SessionGate>)
    fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), { target: { value: 'editor@zoo-a.test' } })
    fireEvent.change(screen.getByLabelText('Passwort'), { target: { value: 'falsch' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Anmelden' })) })
    expect(signIn).toHaveBeenCalledWith('editor@zoo-a.test', 'falsch')
    expect(screen.getByRole('alert')).toHaveTextContent('E-Mail-Adresse oder Passwort ist falsch.')
    expect(screen.queryByText('Editor geöffnet')).toBeNull()
  })

  it('sends a password reset without revealing whether the account exists', async () => {
    render(<SessionGate>{editor}</SessionGate>)
    fireEvent.click(screen.getByRole('button', { name: 'Passwort vergessen?' }))
    expect(screen.queryByLabelText('Passwort')).toBeNull()
    fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), { target: { value: 'wer@zoo.test' } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Link senden' })) })
    expect(sendPasswordReset).toHaveBeenCalledWith('wer@zoo.test')
    expect(screen.getByRole('status')).toHaveTextContent('Falls ein Konto zu dieser Adresse existiert')
  })

  it('lets the user choose a zoo and then renders the editor for it', () => {
    useSessionStore.setState({ status: 'choosingZoo', memberships: [{ zooId: 'zoo-a', zooName: 'Zoo A', role: 'editor' }, { zooId: 'zoo-b', zooName: 'Zoo B', role: 'viewer' }] })
    const { rerender } = render(<SessionGate>{(zoo) => <div>Editor {zoo.zooId}</div>}</SessionGate>)
    expect(screen.getByText('Lesezugriff')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Zoo B/ }))
    expect(selectZoo).toHaveBeenCalledWith('zoo-b')
    act(() => useSessionStore.setState({ status: 'ready', zoo: { zooId: 'zoo-b', zooName: 'Zoo B', role: 'viewer' } }))
    rerender(<SessionGate>{(zoo) => <div>Editor {zoo.zooId}</div>}</SessionGate>)
    expect(screen.getByText('Editor zoo-b')).toBeInTheDocument()
  })

  it('explains when no zoo is assigned', () => {
    useSessionStore.setState({ status: 'choosingZoo', memberships: [] })
    render(<SessionGate>{editor}</SessionGate>)
    expect(screen.getByText('Kein Zoo zugeordnet')).toBeInTheDocument()
  })
})

describe('SessionMenu', () => {
  it('shows the zoo and role only in the Firebase mode', () => {
    useSessionStore.setState({ status: 'ready', zoo: { zooId: 'zoo-a', zooName: 'Zoo A', role: 'owner' }, memberships: [{ zooId: 'zoo-a', zooName: 'Zoo A', role: 'owner' }] })
    const { rerender } = render(<SessionMenu />)
    expect(screen.getByText('Zoo A')).toBeInTheDocument()
    expect(screen.getByText('Inhaber')).toBeInTheDocument()
    expect(screen.queryByText('Zoo wechseln')).toBeNull()
    act(() => useSessionStore.setState({ mode: 'local' }))
    rerender(<SessionMenu />)
    expect(screen.queryByText('Zoo A')).toBeNull()
  })
})
