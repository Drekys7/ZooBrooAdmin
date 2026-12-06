import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Trash2, UserPlus, Users, X } from 'lucide-react'
import { canInviteRole, INVITE_VALID_DAYS, inviteLink, ROLE_LABELS, ZooRoleSchema, type PendingInvite, type ZooMember, type ZooMembership, type ZooRole } from '../application'
import { useSessionStore } from '../store/sessionStore'
import { CopyLink } from './CopyLink'
import './session.css'

const formatDate = (value: string) => new Date(value).toLocaleDateString('de-DE', { day: '2-digit', month: 'short', year: 'numeric' })

/** Members and invitations of the open zoo (owners, admins and platform administrators). */
export function TeamDialog({ zoo, onClose }: { zoo: ZooMembership; onClose: () => void }) {
  const zooAdmin = useSessionStore((state) => state.zooAdmin)
  const user = useSessionStore((state) => state.user)
  const inviter = zoo.viaPlatform || user?.platformAdmin ? 'platformAdmin' : zoo.role
  const roles = ZooRoleSchema.options.filter((role) => canInviteRole(inviter, role))
  const [members, setMembers] = useState<ZooMember[]>([])
  const [invites, setInvites] = useState<PendingInvite[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<ZooRole>('editor')
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!zooAdmin) return
    try {
      const [nextMembers, nextInvites] = await Promise.all([zooAdmin.listMembers(zoo.zooId), zooAdmin.listInvites(zoo.zooId)])
      setMembers(nextMembers); setInvites(nextInvites)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Team konnte nicht geladen werden.')
    }
  }, [zooAdmin, zoo.zooId])

  useEffect(() => { void load() }, [load])

  const invite = async (event: FormEvent) => {
    event.preventDefault()
    if (!zooAdmin) return
    setBusy(true); setError(null); setLink(null)
    try {
      const result = await zooAdmin.createInvite({ zooId: zoo.zooId, email, role })
      setLink(inviteLink(window.location.origin, result.token))
      setEmail('')
      await load()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Einladung fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }

  const revoke = async (inviteId: string) => {
    if (!zooAdmin) return
    try { await zooAdmin.revokeInvite(zoo.zooId, inviteId); await load() } catch (reason) { setError(reason instanceof Error ? reason.message : 'Widerruf fehlgeschlagen.') }
  }

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal team-dialog" role="dialog" aria-modal="true" aria-labelledby="team-title">
        <button className="icon-button modal-close" onClick={onClose} aria-label="Schließen"><X size={17} /></button>
        <h2 id="team-title"><Users size={19} />Team · {zoo.zooName}</h2>

        <h3>Mitglieder</h3>
        <ul className="team-list">
          {members.map((member) => <li key={member.uid}><span>{member.email ?? member.uid}</span><small>{ROLE_LABELS[member.role]}</small></li>)}
          {members.length === 0 && <li className="team-empty">Noch keine Mitglieder.</li>}
        </ul>

        <h3>Offene Einladungen</h3>
        <ul className="team-list">
          {invites.map((entry) => (
            <li key={entry.inviteId}>
              <span>{entry.email}</span><small>{ROLE_LABELS[entry.role]} · gültig bis {formatDate(entry.expiresAt)}</small>
              <button className="icon-button subtle" onClick={() => void revoke(entry.inviteId)} title="Einladung widerrufen" aria-label={`Einladung für ${entry.email} widerrufen`}><Trash2 size={15} /></button>
            </li>
          ))}
          {invites.length === 0 && <li className="team-empty">Keine offenen Einladungen.</li>}
        </ul>

        <h3>Einladen</h3>
        <form className="team-invite" onSubmit={invite}>
          <label className="field"><span>E-Mail-Adresse</span><input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} /></label>
          <label className="field"><span>Rolle</span>
            <select value={role} onChange={(event) => setRole(event.target.value as ZooRole)}>
              {roles.map((entry) => <option key={entry} value={entry}>{ROLE_LABELS[entry]}</option>)}
            </select>
          </label>
          <button className="button primary" type="submit" disabled={busy}><UserPlus size={15} />Einladung erstellen</button>
        </form>
        {error && <p className="session-message error" role="alert">{error}</p>}
        {link && <CopyLink link={link} hint={`Senden Sie diesen Link an die eingeladene Person. Er ist ${INVITE_VALID_DAYS} Tage gültig und kann nur einmal verwendet werden.`} />}
      </section>
    </div>
  )
}
