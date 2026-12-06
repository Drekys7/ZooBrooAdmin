import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Building2, ChevronRight, KeyRound, LogOut, Plus, Users } from 'lucide-react'
import {
  canManageTeam,
  inviteLink,
  INVITE_VALID_DAYS,
  membershipLabel,
  PASSWORD_MIN_LENGTH,
  ROLE_LABELS,
  suggestSlug,
  type ZooMembership,
} from '../application'
import { useSessionStore } from '../store/sessionStore'
import { CopyLink } from './CopyLink'
import { TeamDialog } from './TeamDialog'
import './session.css'

const errorText = (reason: unknown, fallback: string) => (reason instanceof Error ? reason.message : fallback)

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
      setError(errorText(reason, 'Unbekannter Fehler'))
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

function InviteScreen() {
  const invite = useSessionStore((state) => state.invite)
  const user = useSessionStore((state) => state.user)
  const acceptInvite = useSessionStore((state) => state.acceptInvite)
  const dismissInvite = useSessionStore((state) => state.dismissInvite)
  const signIn = useSessionStore((state) => state.signIn)
  const signOut = useSessionStore((state) => state.signOut)
  const [hasAccount, setHasAccount] = useState(false)
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const description = invite?.description

  if (!invite || (!description && !invite.error)) return <SessionCard title="Einladung wird geprüft …" />
  if (!description) {
    return (
      <SessionCard title="Einladung ungültig">
        <p className="session-message error" role="alert">{invite.error}</p>
        <button className="button primary session-submit" onClick={dismissInvite}>Zur Anmeldung</button>
      </SessionCard>
    )
  }
  if (description.status !== 'open') {
    return (
      <SessionCard title={description.status === 'accepted' ? 'Einladung bereits angenommen' : 'Einladung abgelaufen'} subtitle={description.zooName}>
        <p className="session-text">{description.status === 'accepted'
          ? 'Diese Einladung wurde bereits verwendet. Melden Sie sich mit Ihrem Konto an.'
          : 'Bitten Sie die Person, die Sie eingeladen hat, um eine neue Einladung.'}</p>
        <button className="button primary session-submit" onClick={dismissInvite}>Zur Anmeldung</button>
      </SessionCard>
    )
  }

  const run = async (action: () => Promise<void>) => {
    setBusy(true); setError(null)
    try { await action() } catch (reason) { setError(errorText(reason, 'Unbekannter Fehler')) } finally { setBusy(false) }
  }
  const subtitle = `${description.email} · ${ROLE_LABELS[description.role]}`
  const sameAccount = user && (user.email ?? '').toLowerCase() === description.email

  if (user) {
    return (
      <SessionCard title={`Einladung zu ${description.zooName}`} subtitle={subtitle}>
        {sameAccount
          ? <button className="button primary session-submit" disabled={busy} onClick={() => void run(() => acceptInvite())}>Einladung annehmen</button>
          : <p className="session-message error" role="alert">Sie sind als {user.email} angemeldet. Diese Einladung gilt für {description.email}.</p>}
        {error && <p className="session-message error" role="alert">{error}</p>}
        <button className="text-button session-switch" onClick={() => void signOut()}>Abmelden</button>
      </SessionCard>
    )
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (hasAccount) return void run(() => signIn(description.email, password))
    if (password !== repeat) return setError('Die Passwörter stimmen nicht überein.')
    void run(() => acceptInvite(password))
  }

  return (
    <SessionCard title={`Einladung zu ${description.zooName}`} subtitle={subtitle}>
      <form className="session-form" onSubmit={submit}>
        <label className="field"><span>E-Mail-Adresse</span><input type="email" autoComplete="username" readOnly value={description.email} /></label>
        <label className="field"><span>{hasAccount ? 'Passwort' : `Neues Passwort (mindestens ${PASSWORD_MIN_LENGTH} Zeichen)`}</span>
          <input type="password" autoComplete={hasAccount ? 'current-password' : 'new-password'} required minLength={hasAccount ? undefined : PASSWORD_MIN_LENGTH} value={password} onChange={(event) => setPassword(event.target.value)} autoFocus />
        </label>
        {!hasAccount && (
          <label className="field"><span>Passwort wiederholen</span>
            <input type="password" autoComplete="new-password" required value={repeat} onChange={(event) => setRepeat(event.target.value)} />
          </label>
        )}
        {error && <p className="session-message error" role="alert">{error}</p>}
        <button className="button primary session-submit" type="submit" disabled={busy}>{hasAccount ? 'Anmelden' : 'Konto erstellen und beitreten'}</button>
        <button className="text-button session-switch" type="button" onClick={() => { setHasAccount(!hasAccount); setError(null) }}>
          {hasAccount ? 'Ich habe noch kein Konto' : 'Ich habe bereits ein Konto'}
        </button>
      </form>
    </SessionCard>
  )
}

function CreateZooForm({ onCancel }: { onCancel: () => void }) {
  const zooAdmin = useSessionStore((state) => state.zooAdmin)
  const [name, setName] = useState('')
  const [zooId, setZooId] = useState('')
  const [slug, setSlug] = useState('')
  const [ownerEmail, setOwnerEmail] = useState('')
  const [touched, setTouched] = useState({ zooId: false, slug: false })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [link, setLink] = useState<string | null>(null)

  const changeName = (value: string) => {
    setName(value)
    if (!touched.zooId) setZooId(suggestSlug(value))
    if (!touched.slug) setSlug(suggestSlug(value))
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!zooAdmin) return
    setBusy(true); setError(null)
    try {
      const result = await zooAdmin.createZoo({ zooId, name, slug, ownerEmail })
      setLink(inviteLink(window.location.origin, result.inviteToken))
    } catch (reason) {
      setError(errorText(reason, 'Der Zoo konnte nicht angelegt werden.'))
    } finally {
      setBusy(false)
    }
  }

  if (link) {
    return (
      <div className="session-form">
        <p className="session-message" role="status">Der Zoo „{name}“ wurde angelegt. Senden Sie den Einladungslink an {ownerEmail}.</p>
        <CopyLink link={link} hint={`Der Link ist ${INVITE_VALID_DAYS} Tage gültig und kann nur einmal verwendet werden.`} />
        <button className="button primary session-submit" onClick={() => window.location.reload()}>Fertig</button>
      </div>
    )
  }

  return (
    <form className="session-form" onSubmit={submit}>
      <label className="field"><span>Name des Zoos</span><input required value={name} onChange={(event) => changeName(event.target.value)} autoFocus /></label>
      <label className="field"><span>Zoo-ID (unveränderlich)</span><input required value={zooId} onChange={(event) => { setTouched({ ...touched, zooId: true }); setZooId(event.target.value) }} /></label>
      <label className="field"><span>Adresse der Karte (/{slug || '…'})</span><input required value={slug} onChange={(event) => { setTouched({ ...touched, slug: true }); setSlug(event.target.value) }} /></label>
      <label className="field"><span>E-Mail-Adresse der Inhaberin / des Inhabers</span><input type="email" required value={ownerEmail} onChange={(event) => setOwnerEmail(event.target.value)} /></label>
      {error && <p className="session-message error" role="alert">{error}</p>}
      <button className="button primary session-submit" type="submit" disabled={busy}><Plus size={15} />Zoo anlegen</button>
      <button className="text-button session-switch" type="button" onClick={onCancel}>Abbrechen</button>
    </form>
  )
}

function ZooChooser() {
  const memberships = useSessionStore((state) => state.memberships)
  const user = useSessionStore((state) => state.user)
  const selectZoo = useSessionStore((state) => state.selectZoo)
  const signOut = useSessionStore((state) => state.signOut)
  const [creating, setCreating] = useState(false)

  if (creating) return <SessionCard title="Neuen Zoo anlegen" subtitle="Plattformverwaltung"><CreateZooForm onCancel={() => setCreating(false)} /></SessionCard>

  if (memberships.length === 0 && !user?.platformAdmin) {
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
              <span><strong>{zoo.zooName}</strong><small>{membershipLabel(zoo)}</small></span>
              <ChevronRight size={16} />
            </button>
          </li>
        ))}
        {memberships.length === 0 && <li className="team-empty">Auf der Plattform gibt es noch keinen Zoo.</li>}
      </ul>
      {user?.platformAdmin && <button className="button ghost session-submit session-create" onClick={() => setCreating(true)}><Plus size={15} />Neuen Zoo anlegen</button>}
      <button className="text-button session-switch" onClick={() => void signOut()}>Abmelden</button>
    </SessionCard>
  )
}

/** Shows sign-in, invitations and zoo selection (Firebase mode) and renders the editor once a zoo is chosen. */
export function SessionGate({ children }: { children: (zoo: ZooMembership) => ReactNode }) {
  const status = useSessionStore((state) => state.status)
  const zoo = useSessionStore((state) => state.zoo)
  const error = useSessionStore((state) => state.error)
  const user = useSessionStore((state) => state.user)
  const start = useSessionStore((state) => state.start)
  const signOut = useSessionStore((state) => state.signOut)

  useEffect(() => { void start() }, [start])

  if (status === 'ready' && zoo) return <>{children(zoo)}</>
  if (status === 'invite') return <InviteScreen />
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

/** Zoo, role, team and sign-out in the top bar. Renders nothing in the local mode. */
export function SessionMenu() {
  const mode = useSessionStore((state) => state.mode)
  const zoo = useSessionStore((state) => state.zoo)
  const user = useSessionStore((state) => state.user)
  const memberships = useSessionStore((state) => state.memberships)
  const switchZoo = useSessionStore((state) => state.switchZoo)
  const signOut = useSessionStore((state) => state.signOut)
  const [teamOpen, setTeamOpen] = useState(false)
  if (mode !== 'firebase' || !zoo) return null
  const canTeam = user?.platformAdmin || (!zoo.viaPlatform && canManageTeam(zoo.role))
  return (
    <div className="session-menu" title={user?.email ?? undefined}>
      <span className="session-menu-zoo"><strong>{zoo.zooName}</strong><small>{membershipLabel(zoo)}</small></span>
      {canTeam && <button className="button topbar-plain" onClick={() => setTeamOpen(true)} title="Mitglieder und Einladungen"><Users size={15} /><span className="optional-label">Team</span></button>}
      {(memberships.length > 1 || user?.platformAdmin) && <button className="button topbar-plain" onClick={switchZoo} title="Anderen Zoo öffnen"><Building2 size={15} /><span className="optional-label">Zoo wechseln</span></button>}
      <button className="icon-button" onClick={() => void signOut()} title="Abmelden" aria-label="Abmelden"><LogOut size={17} /></button>
      {/* The top bar creates its own containing block; the dialog must cover the whole window. */}
      {teamOpen && createPortal(<TeamDialog zoo={zoo} onClose={() => setTeamOpen(false)} />, document.body)}
    </div>
  )
}
