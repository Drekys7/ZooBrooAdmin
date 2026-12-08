import { useState } from 'react'
import { Check, Copy, ExternalLink } from 'lucide-react'

/** Public address of the visitor map with copy and open actions (publish popover). */
export function PublicMapLink({ url, published }: { url: string; published: boolean }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }
  return (
    <div className="public-map-link">
      <span className="eyebrow">Öffentliche Karte</span>
      <a className="public-map-link__url" href={url} target="_blank" rel="noopener noreferrer">{url.replace(/^https?:\/\//, '')}</a>
      <div className="public-map-link__actions">
        <button className="button ghost" type="button" onClick={() => void copy()}>{copied ? <><Check size={15} aria-hidden="true" />Kopiert</> : <><Copy size={15} aria-hidden="true" />Link kopieren</>}</button>
        <a className="button ghost" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden="true" />Öffnen</a>
      </div>
      {!published && <small>Erreichbar nach der ersten Veröffentlichung.</small>}
    </div>
  )
}
