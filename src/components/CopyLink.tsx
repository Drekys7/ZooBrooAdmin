import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

/** Shows an invitation link with a copy button. The link is the only way to deliver it (no e-mail service yet). */
export function CopyLink({ link, hint }: { link: string; hint?: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="copy-link">
      <input readOnly value={link} aria-label="Einladungslink" onFocus={(event) => event.currentTarget.select()} />
      <button className="button ghost" type="button" onClick={() => void copy()}>{copied ? <><Check size={15} />Kopiert</> : <><Copy size={15} />Kopieren</>}</button>
      {hint && <p>{hint}</p>}
    </div>
  )
}
