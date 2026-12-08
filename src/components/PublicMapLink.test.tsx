import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { publicMapUrl } from '../application'
import { PublicMapLink } from './PublicMapLink'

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

  it('says when the map is not reachable yet', () => {
    render(<PublicMapLink url="https://zoobros-dev.web.app/tierpark" published={false} />)
    expect(screen.getByText('Erreichbar nach der ersten Veröffentlichung.')).toBeInTheDocument()
  })
})
