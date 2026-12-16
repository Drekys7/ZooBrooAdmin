import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { publicMapUrl } from '../application'
import { PublicMapLink } from './PublicMapLink'
import { qrCodeSvg } from './qr-code'

afterEach(cleanup)

describe('publicMapUrl', () => {
  it('joins the map site and the slug', () => {
    expect(publicMapUrl('https://zoobros-dev.web.app', 'zoo-osna-test')).toBe('https://zoobros-dev.web.app/zoo-osna-test')
    expect(publicMapUrl(' https://karte.example.de/ ', 'tierpark')).toBe('https://karte.example.de/tierpark')
  })

  it('shows no link without a map site or with a missing or invalid slug', () => {
    expect(publicMapUrl(undefined, 'tierpark')).toBeNull()
    expect(publicMapUrl('', 'tierpark')).toBeNull()
    expect(publicMapUrl('https://zoobros-dev.web.app', undefined)).toBeNull()
    expect(publicMapUrl('https://zoobros-dev.web.app', 'Tier Park')).toBeNull()
    expect(publicMapUrl('https://zoobros-dev.web.app', 'admin')).toBeNull()
    expect(publicMapUrl('zoobros-dev.web.app', 'tierpark')).toBeNull()
    expect(publicMapUrl('javascript:alert(1)', 'tierpark')).toBeNull()
  })
})

describe('qrCodeSvg', () => {
  it('draws a QR code with finder patterns and a quiet zone', () => {
    const svg = qrCodeSvg('https://zoobros-dev.web.app/zoo-osna-test')
    const size = Number(/viewBox="0 0 (\d+) \1"/.exec(svg)?.[1])
    // 21 + 4n modules plus 4 modules of quiet zone on each side
    expect((size - 8 - 21) % 4).toBe(0)
    // top-left corner of the top-left finder pattern sits right after the quiet zone
    expect(svg).toContain('M4 4h1v1h-1z')
    expect(svg).not.toContain('M3 ')
  })
})

describe('PublicMapLink', () => {
  it('links to the map and copies the address', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    render(<PublicMapLink url="https://zoobros-dev.web.app/tierpark" published />)
    expect(screen.getByRole('link', { name: 'zoobros-dev.web.app/tierpark' })).toHaveAttribute('href', 'https://zoobros-dev.web.app/tierpark')
    expect(screen.getByRole('link', { name: 'Öffnen' })).toHaveAttribute('target', '_blank')
    expect(screen.queryByText(/Erreichbar nach/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Link kopieren' }))
    expect(writeText).toHaveBeenCalledWith('https://zoobros-dev.web.app/tierpark')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Kopiert' })).toBeInTheDocument())
  })

  it('shows a QR code of the address that can be saved', () => {
    render(<PublicMapLink url="https://zoobros-dev.web.app/tierpark" published />)
    const image = screen.getByRole('img', { name: 'QR-Code für zoobros-dev.web.app/tierpark' })
    expect(image.getAttribute('src')).toMatch(/^data:image\/svg\+xml/)
    const save = screen.getByRole('link', { name: 'QR-Code speichern' })
    expect(save).toHaveAttribute('download', 'qr-tierpark.svg')
    expect(save).toHaveAttribute('href', image.getAttribute('src'))
  })

  it('says when the map is not reachable yet', () => {
    render(<PublicMapLink url="https://zoobros-dev.web.app/tierpark" published={false} />)
    expect(screen.getByText('Erreichbar nach der ersten Veröffentlichung.')).toBeInTheDocument()
  })
})
