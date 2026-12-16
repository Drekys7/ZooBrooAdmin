import { useMemo, useState } from 'react'
import { Check, Copy, Download, ExternalLink } from 'lucide-react'
import { qrCodeSvg, svgDataUrl } from './qr-code'

function slugFromUrl(url: string): string {
  return url.replace(/\/+$/, '').split('/').pop() || 'karte'
}

/** Public address of the visitor map with copy and open actions and its QR code (publish popover). */
export function PublicMapLink({ url, published }: { url: string; published: boolean }) {
  const [copied, setCopied] = useState(false)
  const shownUrl = url.replace(/^https?:\/\//, '')
  const qrUrl = useMemo(() => svgDataUrl(qrCodeSvg(url)), [url])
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
      <a className="public-map-link__url" href={url} target="_blank" rel="noopener noreferrer">{shownUrl}</a>
      <div className="public-map-link__actions">
        <button className="button ghost" type="button" onClick={() => void copy()}>{copied ? <><Check size={15} aria-hidden="true" />Kopiert</> : <><Copy size={15} aria-hidden="true" />Link kopieren</>}</button>
        <a className="button ghost" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden="true" />Öffnen</a>
      </div>
      <div className="public-map-link__qr">
        <img src={qrUrl} alt={`QR-Code für ${shownUrl}`} width={132} height={132} />
        <a className="button ghost" href={qrUrl} download={`qr-${slugFromUrl(url)}.svg`}><Download size={15} aria-hidden="true" />QR-Code speichern</a>
      </div>
      {!published && <small>Erreichbar nach der ersten Veröffentlichung.</small>}
    </div>
  )
}
