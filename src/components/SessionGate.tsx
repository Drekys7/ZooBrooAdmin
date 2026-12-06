import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Building2, ChevronRight, KeyRound, LogOut } from 'lucide-react'
import { ROLE_LABELS, type ZooMembership } from '../application'
import { useSessionStore } from '../store/sessionStore'
import './session.css'

function SessionCard({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="loading-screen session-screen">
      <section className="session-card" aria-label={title}>
        <div className="loading-logo session-logo"><img src="/zooweb/icons/paw.png" alt="" /></div>
        <h1>{title}</h1>
        {subtitle && <p className="session-subtitle">{subtitle}</p>}
        {children}
      </section>
    </div>
  )
}

function SignInForm() {
  const signIn = useSessionStore((state) => state.signIn)
  const sendPasswordReset = useSessionStore((state) => state.sendPasswordReset)
  const [mode, setMode] = useState<'signIn' | 'reset'>('signIn')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true); setError(null); setNotice(null)
    try {
      if (mode === 'signIn') await signIn(email, password)
      else {
        await sendPasswordReset(email)
        setNotice('Falls ein Konto zu dieser Adresse existiert, wurde eine E-Mail zum Zurücksetzen des Passworts gesendet.')
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unbekannter Fehler')
    } finally {
      setBusy(false)
    }
  }

  const switchMode = (next: 'signIn' | 'reset') => { setMode(next); setError(null); setNotice(null) }

  return (
    <SessionCard title={mode === 'signIn' ? 'Anmelden' : 'Passwort zurücksetzen'} subtitle="ZooBroo · Karteneditor">
      <form className="session-form" onSubmit={submit}>
        <label className="field"><span>E-Mail-Adresse</span>
          <input type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} autoFocus />
        </label>
        {mode === 'signIn' && (
          <label className="field"><span>Passwort</span>
            <input type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
        )}
        {error && <p className="session-message error" role="alert">{error}</p>}
        {notice && <p className="session-message" role="status">{notice}</p>}
        <button className="button primary session-submit" type="submit" disabled={busy}>
          {mode === 'signIn' ? 'Anmelden' : <><KeyRound size={15} />Link senden</>}
        </button>
        <button className="text-button session-switch" type="button" onClick={() => switchMode(mode === 'signIn' ? 'reset' : 'signIn')}>
          {mode === 'signIn' ? 'Passwort vergessen?' : 'Zurück zur Anmeldung'}
        </button>
      </form>
    </SessionCard>
  )
}

function ZooChooser() {
  const memberships = useSessionStore((state) => state.memberships)
  const user = useSessionStore((state) => state.user)
  const selectZoo = useSessionStore((state) => state.selectZoo)
  const signOut = useSessionStore((state) => state.signOut)
  if (memberships.length === 0) {
    return (
      <SessionCard title="Kein Zoo zugeordnet" subtitle={user?.email ?? undefined}>
        <p className="session-text">Ihrem Konto ist noch kein Zoo zugeordnet. Bitte wenden Sie sich an das ZooBroo-Team oder an die Person, die Sie eingeladen hat.</p>
        <button className="button ghost session-submit" onClick={() => void signOut()}><LogOut size={15} />Abmelden</button>
      </SessionCard>
    )
  }
  return (
    <SessionCard title="Zoo auswählen" subtitle={user?.email ?? undefined}>
      <ul className="session-zoos">
        {memberships.map((zoo) => (
          <li key={zoo.zooId}>
            <button className="session-zoo" onClick={() => selectZoo(zoo.zooId)}>
              <Building2 size={18} />
              <span><strong>{zoo.zooName}</strong><small>{ROLE_LABELS[zoo.role]}</small></span>
              <ChevronRight size={16} />
            </button>
          </li>
        ))}
      </ul>
      <button className="text-button session-switch" onClick={() => void signOut()}>Abmelden</button>
    </SessionCard>
  )
}

/** Shows sign-in and zoo selection (Firebase mode) and renders the editor once a zoo is chosen. */
export function SessionGate({ children }: { children: (zoo: ZooMembership) => ReactNode }) {
  const status = useSessionStore((state) => state.status)
  const zoo = useSessionStore((state) => state.zoo)
  const error = useSessionStore((state) => state.error)
  const user = useSessionStore((state) => state.user)
  const start = useSessionStore((state) => state.start)
  const signOut = useSessionStore((state) => state.signOut)

  useEffect(() => { void start() }, [start])

  if (status === 'ready' && zoo) return <>{children(zoo)}</>
  if (status === 'signedOut') return <SignInForm />
  if (status === 'choosingZoo') return <ZooChooser />
  if (status === 'error') {
    return (
      <SessionCard title="Anmeldung nicht möglich">
        <p className="session-message error" role="alert">{error}</p>
        <button className="button primary session-submit" onClick={() => window.location.reload()}>Erneut versuchen</button>
        {user && <button className="text-button session-switch" onClick={() => void signOut()}>Abmelden</button>}
      </SessionCard>
    )
  }
  return (
    <div className="loading-screen"><div className="loading-box"><div className="loading-logo"><img src="/zooweb/icons/paw.png" alt="" /></div><strong>ZooBroo · Karteneditor</strong><span>{status === 'loadingZoos' ? 'Zoos werden geladen …' : 'Anmeldung wird geprüft …'}</span></div></div>
  )
}

/** Zoo, role and sign-out in the top bar. Renders nothing in the local mode. */
export function SessionMenu() {
  const mode = useSessionStore((state) => state.mode)
  const zoo = useSessionStore((state) => state.zoo)
  const user = useSessionStore((state) => state.user)
  const memberships = useSessionStore((state) => state.memberships)
  const switchZoo = useSessionStore((state) => state.switchZoo)
  const signOut = useSessionStore((state) => state.signOut)
  if (mode !== 'firebase' || !zoo) return null
  return (
    <div className="session-menu" title={user?.email ?? undefined}>
      <span className="session-menu-zoo"><strong>{zoo.zooName}</strong><small>{ROLE_LABELS[zoo.role]}</small></span>
      {memberships.length > 1 && <button className="button topbar-plain" onClick={switchZoo} title="Anderen Zoo öffnen"><Building2 size={15} /><span className="optional-label">Zoo wechseln</span></button>}
      <button className="icon-button" onClick={() => void signOut()} title="Abmelden" aria-label="Abmelden"><LogOut size={17} /></button>
    </div>
  )
}
