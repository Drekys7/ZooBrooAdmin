import { useState, type FormEvent } from 'react'
import { ImageIcon, Trash2, X } from 'lucide-react'
import { ZooProfileSchema, type MapItem, type ZooProfile } from '../domain'
import { DialogFrame, type FrameLayout } from './DialogFrame'

export type ZooProfileDraft = {
  name: string
  openingHours: string
  websiteUrl: string
  ticketsUrl: string
  imprintUrl: string
  privacyUrl: string
  phone: string
  email: string
  address: string
  mainEntranceItemId: string
}

type TextField = Exclude<keyof ZooProfileDraft, 'mainEntranceItemId'>

const linkFields: Array<{ key: TextField; label: string; placeholder: string }> = [
  { key: 'websiteUrl', label: 'Website', placeholder: 'https://www.zoo-beispiel.de' },
  { key: 'ticketsUrl', label: 'Tickets', placeholder: 'https://www.zoo-beispiel.de/tickets' },
  { key: 'imprintUrl', label: 'Impressum', placeholder: 'https://www.zoo-beispiel.de/impressum' },
  { key: 'privacyUrl', label: 'Datenschutz', placeholder: 'https://www.zoo-beispiel.de/datenschutz' },
]

function draftFrom(profile: ZooProfile): ZooProfileDraft {
  return {
    name: profile.name, openingHours: profile.openingHours ?? '',
    websiteUrl: profile.websiteUrl ?? '', ticketsUrl: profile.ticketsUrl ?? '',
    imprintUrl: profile.imprintUrl ?? '', privacyUrl: profile.privacyUrl ?? '',
    phone: profile.phone ?? '', email: profile.email ?? '', address: profile.address ?? '',
    mainEntranceItemId: profile.mainEntranceItemId ?? '',
  }
}

function invalidField(key: TextField, value: string): boolean {
  if (key === 'name') return !value.trim()
  return value.trim() !== '' && !ZooProfileSchema.shape[key].safeParse(value.trim()).success
}

/**
 * Edits the zoo's identity and visitor information. Name and opening hours are
 * edited in the current content language; all other fields are shared.
 */
export function ZooProfileDialog({ profile, localized, contentLocale, defaultLocale, items, logoUrl, onSave, onChooseLogo, onRemoveLogo, onClose, layout = 'dialog' }: {
  profile: ZooProfile
  localized: ZooProfile
  contentLocale: string
  defaultLocale: string
  items: readonly MapItem[]
  logoUrl: string | null
  onSave: (draft: ZooProfileDraft) => void
  onChooseLogo: () => void
  onRemoveLogo: () => void
  onClose: () => void
  /** Page: a section of the admin; saving keeps it open and "Verwerfen" resets the form. */
  layout?: FrameLayout
}) {
  const [draft, setDraft] = useState(() => draftFrom(localized))
  const [error, setError] = useState('')
  const set = (key: keyof ZooProfileDraft) => (event: { target: { value: string } }) => setDraft((current) => ({ ...current, [key]: event.target.value }))
  const invalid = (key: TextField) => invalidField(key, draft[key])
  const entrances = [...items].sort((a, b) => Number(b.type === 'entrance') - Number(a.type === 'entrance') || a.title.localeCompare(b.title, 'de'))
  const translating = contentLocale !== defaultLocale

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const wrong = (Object.keys(draft) as Array<keyof ZooProfileDraft>).filter((key) => key !== 'mainEntranceItemId' && invalid(key))
    if (wrong.length) { setError(wrong.includes('name') ? 'Bitte einen Namen angeben.' : 'Bitte die markierten Felder prüfen: Links beginnen mit https://, die E-Mail-Adresse muss gültig sein.'); return }
    try { onSave(draft); if (layout === 'dialog') onClose() } catch (cause) { setError(cause instanceof Error ? cause.message : 'Profil konnte nicht gespeichert werden.') }
  }

  const field = (key: TextField, label: string, options: { placeholder?: string; type?: string; hint?: string } = {}) => (
    <label className={`field${invalid(key) ? ' is-invalid' : ''}`}>
      <span>{label}{options.hint && <small> · {options.hint}</small>}</span>
      <input type={options.type ?? 'text'} value={draft[key]} onChange={set(key)} placeholder={options.placeholder} aria-invalid={invalid(key)} />
    </label>
  )

  return <DialogFrame layout={layout} className="zoo-profile" labelledBy="zoo-profile-title" onDismiss={onClose} onKeyDown={(event) => { if (layout === 'dialog' && event.key === 'Escape') onClose() }}>
      <header className="asset-header"><div><span className="eyebrow">Zoo</span><h2 id="zoo-profile-title">Zooprofil</h2></div>{layout === 'dialog' && <button type="button" className="icon-button" aria-label="Schließen" onClick={onClose}><X size={18} /></button>}</header>
      <form className="zoo-profile__content" onSubmit={submit} noValidate>
        <p>Alles, was diesen Zoo von anderen unterscheidet. Die Angaben erscheinen in der Besucherkarte nach dem nächsten Veröffentlichen.</p>

        <h3>Identität</h3>
        <div className="zoo-profile__identity">
          <div className="zoo-profile__logo">
            {logoUrl ? <img src={logoUrl} alt="Logo" /> : <ImageIcon size={26} />}
          </div>
          <div className="zoo-profile__identity-fields">
            {field('name', 'Name des Zoos', { placeholder: profile.name, hint: translating ? `Sprache ${contentLocale.toUpperCase()}` : undefined })}
            <div className="zoo-profile__logo-actions">
              <button type="button" className="button compact" onClick={onChooseLogo}><ImageIcon size={14} />{logoUrl ? 'Logo ändern' : 'Logo wählen'}</button>
              {logoUrl && <button type="button" className="button ghost compact" onClick={onRemoveLogo}><Trash2 size={14} />Entfernen</button>}
            </div>
          </div>
        </div>

        <h3>Besuch</h3>
        <label className="field">
          <span>Öffnungszeiten{translating && <small> · Sprache {contentLocale.toUpperCase()}</small>}</span>
          <textarea value={draft.openingHours} onChange={set('openingHours')} placeholder={'Täglich 9–18 Uhr\nLetzter Einlass 17 Uhr'} />
        </label>
        <label className="field">
          <span>Haupteingang <small>· Startpunkt „Sie sind hier“, solange kein GPS verfügbar ist</small></span>
          <select value={draft.mainEntranceItemId} onChange={set('mainEntranceItemId')}>
            <option value="">Kein Haupteingang</option>
            {entrances.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
          </select>
        </label>

        <h3>Links</h3>
        <div className="zoo-profile__grid">{linkFields.map(({ key, label, placeholder }) => <div key={key}>{field(key, label, { placeholder, type: 'url' })}</div>)}</div>

        <h3>Kontakt</h3>
        <div className="zoo-profile__grid">
          {field('phone', 'Telefon', { placeholder: '+49 541 951050', type: 'tel' })}
          {field('email', 'E-Mail', { placeholder: 'info@zoo-beispiel.de', type: 'email' })}
        </div>
        {field('address', 'Adresse', { placeholder: 'Zooweg 1, 12345 Musterstadt' })}

        {error && <p className="zoo-profile__error" role="alert">{error}</p>}
        <div className="modal-actions">
          {layout === 'dialog'
            ? <button type="button" className="button ghost" onClick={onClose}>Abbrechen</button>
            : <button type="button" className="button ghost" onClick={() => { setDraft(draftFrom(localized)); setError('') }}>Verwerfen</button>}
          <button type="submit" className="button primary">Speichern</button>
        </div>
      </form>
  </DialogFrame>
}
