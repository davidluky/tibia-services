// Provenance: site review of 2026-12-30. Each case is something a visitor was
// told wrongly on tibia.davidluky.com, or was not told at all.
import React from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { LanguageProvider } from '@/lib/language-context'
import { BrowseClient } from '@/app/browse/BrowseClient'
import { ServiceRequestsClient } from '@/app/servicos/ServiceRequestsClient'
import { Footer } from '@/components/layout/Footer'
import RegisterClient from '@/app/auth/register/RegisterClient'

const push = jest.fn()
const signUp = jest.fn()
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/browse',
}))
jest.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signUp: (...args: unknown[]) => signUp(...args) } }),
}))

const NO_FILTERS = { vocations: [], gameplay_types: [], weekdays: [], registered_only: false, search: '' }
const show = (ui: React.ReactElement, lang: 'pt' | 'en' = 'pt') =>
  render(<LanguageProvider initialLang={lang}>{ui}</LanguageProvider>)

beforeEach(() => {
  push.mockReset()
  signUp.mockReset()
  localStorage.clear()
})

it('says the catalog is empty instead of blaming filters nobody chose', () => {
  show(<BrowseClient serviceiros={[]} initialFilters={NO_FILTERS} />)
  expect(screen.getByText('Nenhum serviceiro disponível no momento.')).toBeTruthy()
  expect(screen.queryByText(/esses filtros/)).toBeNull()
  expect(screen.getByText('Seg')).toBeTruthy()
  expect(screen.queryByText('Mon')).toBeNull()
})

it('tells visitors that requests cannot receive offers yet', () => {
  show(<ServiceRequestsClient requests={[]} isServiceiro={false} isCustomer={false} isLoggedIn={false} serviceiroGameplayTypes={[]} />)
  expect(screen.getByText(/não recebem propostas pelo site/)).toBeTruthy()
})

it('translates the footer', () => {
  show(<Footer />, 'en')
  expect(screen.getByText('Terms of Use')).toBeTruthy()
})

it('asks for email confirmation when signup returns no session', async () => {
  signUp.mockResolvedValue({ data: { user: { id: 'u' }, session: null }, error: null })
  const { container } = show(<RegisterClient />)
  fireEvent.change(container.querySelector('input[type=password]')!, { target: { value: 'test-only-pw' } })
  fireEvent.submit(container.querySelector('form')!)
  expect((await screen.findByRole('status')).textContent).toContain('link de confirmação')
  expect(push).not.toHaveBeenCalled()
})
