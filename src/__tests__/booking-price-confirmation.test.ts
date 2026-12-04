jest.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({
      status: init?.status ?? 200,
      json: async () => body,
    }),
  },
}))

jest.mock('@/lib/api-helpers', () => ({
  getAuthUser: jest.fn(),
  parseJsonBody: jest.fn(),
  checkActionRateLimit: jest.fn(),
  unauthorized: jest.fn(),
  notFound: jest.fn(),
  forbidden: jest.fn(),
  badRequest: jest.fn(),
  apiError: jest.fn((message: string, status: number) => ({ status, message })),
  tooManyRequests: jest.fn(),
  serverError: jest.fn(),
}))

jest.mock('@/lib/email', () => ({
  sendBookingCreated: jest.fn(),
  sendBookingAccepted: jest.fn(),
  sendBookingDeclined: jest.fn(),
  sendBookingCompleted: jest.fn(),
  sendBookingCancelled: jest.fn(),
}))

jest.mock('@/lib/supabase/admin', () => ({
  createAdminClient: jest.fn(),
}))

import { readFileSync } from 'fs'
import path from 'path'
import type { NextRequest } from 'next/server'
import { PATCH } from '@/app/api/bookings/[id]/route'
import { getAuthUser, parseJsonBody, checkActionRateLimit, badRequest } from '@/lib/api-helpers'
import { createAdminClient } from '@/lib/supabase/admin'

const mockGetAuthUser = getAuthUser as jest.Mock
const mockParseJsonBody = parseJsonBody as jest.Mock
const mockCheckActionRateLimit = checkActionRateLimit as jest.Mock
const mockBadRequest = badRequest as jest.Mock
const mockCreateAdminClient = createAdminClient as jest.Mock

function singleQuery(result: unknown) {
  const query = {
    select: jest.fn(),
    eq: jest.fn(),
    single: jest.fn().mockResolvedValue(result),
    maybeSingle: jest.fn().mockResolvedValue(result),
  }
  query.select.mockReturnValue(query)
  query.eq.mockReturnValue(query)
  return query
}

function supabaseWith(
  bookingRow: Record<string, unknown>,
  selectRows: { id: string }[] | null,
) {
  const actorProfile = singleQuery({ data: { id: 'customer-1', is_banned: false } })
  const bookingFetch = singleQuery({
    data: {
      id: 'booking-1',
      customer_id: 'customer-1',
      serviceiro_id: 'serviceiro-1',
      service_type: 'hunt_x1',
      status: 'active',
      agreed_price_tc: 5000,
      payment_sent_by_customer: false,
      payment_received_by_serviceiro: false,
      ...bookingRow,
    },
  })
  const participantProfiles = {
    select: jest.fn(),
    in: jest.fn().mockResolvedValue({
      data: [
        { id: 'customer-1', display_name: 'Alice' },
        { id: 'serviceiro-1', display_name: 'Bob' },
      ],
    }),
  }
  participantProfiles.select.mockReturnValue(participantProfiles)

  const eqCalls: [string, unknown][] = []
  const selectCalls: string[] = []
  const chain: Record<string, unknown> = {}
  chain.eq = jest.fn((column: string, value: unknown) => {
    eqCalls.push([column, value])
    return chain
  })
  chain.select = jest.fn((columns: string) => {
    selectCalls.push(columns)
    return Promise.resolve({ data: selectRows, error: null })
  })
  chain.then = (resolve: (value: unknown) => unknown) => resolve({ error: null })
  const bookingUpdate = { update: jest.fn().mockReturnValue(chain) }

  let profileCalls = 0
  let bookingCalls = 0
  const from = jest.fn((table: string) => {
    if (table === 'profiles') {
      return profileCalls++ === 0 ? actorProfile : participantProfiles
    }
    if (table === 'bookings') {
      return bookingCalls++ === 0 ? bookingFetch : bookingUpdate
    }
    throw new Error(`Unexpected table: ${table}`)
  })
  return { from, bookingUpdate, eqCalls, selectCalls }
}

function callPatch(supabase: unknown, body: Record<string, unknown>) {
  mockGetAuthUser.mockResolvedValue({ user: { id: 'customer-1' }, supabase })
  mockParseJsonBody.mockResolvedValue({ ok: true, data: body })
  mockCheckActionRateLimit.mockResolvedValue(false)
  mockCreateAdminClient.mockReturnValue({
    from: jest.fn().mockReturnValue({ insert: jest.fn().mockResolvedValue({ error: null }) }),
  })
  return PATCH({} as NextRequest, { params: Promise.resolve({ id: 'booking-1' }) })
}

beforeEach(() => {
  mockBadRequest.mockImplementation((message: string) => ({ status: 400, message }))
})

afterEach(() => {
  jest.resetAllMocks()
})

describe('booking price confirmation', () => {
  it('refuses a confirmation when the stored price is no longer the one the user saw', async () => {
    const supabase = supabaseWith({}, [])
    const response = await callPatch(supabase, { action: 'confirm_price', price_tc: 500 })

    expect(response.status).toBe(409)
    expect(supabase.eqCalls).toContainEqual(['agreed_price_tc', 500])
  })

  it('records the confirmation when the stored price matches', async () => {
    const supabase = supabaseWith({}, [{ id: 'booking-1' }])
    const response = await callPatch(supabase, { action: 'confirm_price', price_tc: 5000 })

    expect(response.status).toBe(200)
    expect(supabase.bookingUpdate.update).toHaveBeenCalledWith({ price_confirmed_by_customer: true })
    expect(supabase.eqCalls).toContainEqual(['agreed_price_tc', 5000])
  })

  it('rejects a confirmation that does not carry the price', async () => {
    const supabase = supabaseWith({}, [{ id: 'booking-1' }])
    const response = await callPatch(supabase, { action: 'confirm_price' })

    expect(response.status).toBe(400)
    expect(supabase.bookingUpdate.update).not.toHaveBeenCalled()
  })

  it('rejects a price change after a payment was marked', async () => {
    const supabase = supabaseWith({ payment_sent_by_customer: true }, [{ id: 'booking-1' }])
    const response = await callPatch(supabase, { action: 'set_price', price_tc: 600 })

    expect(response.status).toBe(400)
    expect(supabase.bookingUpdate.update).not.toHaveBeenCalled()
  })
})

describe('booking price lock migration', () => {
  it('raises when the price changes after a payment was marked', () => {
    const sql = readFileSync(
      path.join(process.cwd(), 'supabase/migrations/20261204001400_booking-price-lock-after-payment.sql'),
      'utf8',
    )
    expect(sql).toContain('Price cannot change after a payment was marked')
    expect(sql).toContain('SET search_path = pg_catalog')
  })
})
