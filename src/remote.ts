import { defaultCrm, defaultLoyalty } from './crm'
import { logoOf } from './logo'
import { bindMediaBusiness, mediaRows } from './mediaFiles'
import { BRAND_COLOR, nameFromEmail } from './format'
import { loadLocal, localSalonRaw } from './local'
import { blankState, guestState } from './seed'
import { getSupabase, readAppToken, writeAppToken } from './supabase'
import type { AccessPerson, Appointment, Client, GiftCard, PayMethod, PendingInvite, Product, Sale, SalonInvite, Service, Staff, State, Status } from './types'

let businessId = ''
bindMediaBusiness(() => businessId)
let latest: State | null = null
let timer = 0
let writing = false
let reportError = (_message: string) => {}

type SessionListener = (user: { id: string; email: string; name: string } | null, event: string) => void
type SessionPayload = {
  token: string
  user_id: string
  email: string
  name: string
  role: string
  business_id: string | null
  lab: boolean
}

const listeners = new Set<SessionListener>()
let sessionEpoch = 0

function notifySession(user: { id: string; email: string; name: string } | null, event: string) {
  for (const listener of listeners) listener(user, event)
}

function rememberSession(payload: SessionPayload | null) {
  sessionEpoch += 1
  if (!payload?.token || !payload.user_id) {
    writeAppToken(null)
    businessId = ''
    return
  }
  writeAppToken(payload.token)
  businessId = payload.business_id ? String(payload.business_id) : ''
}

function token() {
  return readAppToken()
}

async function rpc<T>(fn: string, args: Record<string, unknown>) {
  const supabase = getSupabase()
  if (!supabase) throw new Error('Supabase sem configuração')
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

async function withToken<T>(fn: string, args: Record<string, unknown> = {}) {
  const current = token()
  if (!current) throw new Error('Sessão inválida')
  return rpc<T>(fn, { p_token: current, ...args })
}

export function onSyncError(fn: (message: string) => void) {
  reportError = fn
}

const num = (value: unknown, fallback = 0) => {
  const next = Number(value)
  return Number.isFinite(next) ? next : fallback
}

function fail(error: { message: string } | null, label: string) {
  if (error) throw new Error(`${label}: ${error.message}`)
}

async function syncRows(table: string, rows: Record<string, unknown>[]) {
  if (!businessId || !token()) return
  await withToken('app_sync', { p_table: table, p_rows: rows })
}

function mapMembers(rows: Record<string, unknown>[] | null): AccessPerson[] {
  return (rows ?? []).map((row) => ({
    userId: String(row.user_id ?? ''),
    email: String(row.email ?? ''),
    name: String(row.name ?? ''),
    role: row.role === 'owner' || row.role === 'partner' || row.role === 'employee' ? row.role : 'employee',
  }))
}

function mapInvites(rows: Record<string, unknown>[] | null): SalonInvite[] {
  return (rows ?? []).map((row) => ({
    id: String(row.id ?? ''),
    email: String(row.email ?? ''),
    role: row.role === 'partner' ? 'partner' : 'employee',
    createdAt: String(row.created_at ?? ''),
  }))
}

function isBareSalon(state: State) {
  const name = state.business.name.trim()
  return (
    state.clients.length === 0 &&
    state.appointments.length === 0 &&
    state.sales.length === 0 &&
    state.staff.length <= 1 &&
    (name === 'Meu salão' || name === 'Seu salão' || name === '')
  )
}

function isOwnerHere(state: State, email: string) {
  const mail = email.trim().toLowerCase()
  return state.members.some((person) => person.email.toLowerCase() === mail && person.role === 'owner')
}

async function findSalon(userId: string) {
  const current = await withToken<SessionPayload | null>('app_session')
  if (!current?.user_id || current.user_id !== userId) {
    businessId = ''
    return false
  }
  businessId = current.business_id ? String(current.business_id) : ''
  return Boolean(businessId)
}

function salonStatus(value: unknown): State['business']['status'] {
  if (value === 'trial' || value === 'active' || value === 'expired' || value === 'cancelled') return value
  return 'active'
}

function mapStaff(row: Record<string, unknown>): Staff {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    role: String(row.role ?? ''),
    color: String(row.color ?? BRAND_COLOR),
    email: String(row.email ?? ''),
    phone: String(row.phone ?? ''),
    bookable: Boolean(row.bookable),
    workStart: String(row.work_start ?? '09:00'),
    workEnd: String(row.work_end ?? '18:00'),
    commissionPercent: num(row.commission_percent),
  }
}

function mapService(row: Record<string, unknown>): Service {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    category: String(row.category ?? ''),
    minutes: num(row.minutes, 60),
    price: num(row.price),
    returnDays: num(row.return_days),
  }
}

function mapClient(row: Record<string, unknown>): Client {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    phone: String(row.phone ?? ''),
    notes: String(row.notes ?? ''),
    birthday: String(row.birthday ?? ''),
    allergies: String(row.allergies ?? ''),
    points: num(row.points),
    credit: num(row.credit),
    createdAt: String(row.created_at ?? ''),
  }
}

async function readTable(table: string) {
  const data = await withToken<unknown>('app_select', { p_table: table })
  return (Array.isArray(data) ? data : []) as Record<string, unknown>[]
}

async function readState(email: string, name: string): Promise<State> {
  if (!getSupabase() || !businessId) return guestState()
  const [business, settingsRows, staffRows, servicesRows, priceRows, productRows, clientRows, appointmentRows, saleRows, templateRows, documentRows, outreachRows, waitRows, giftRows, memberRows, inviteRows, mediaRowsRaw] =
    await Promise.all([
      withToken<Record<string, unknown> | null>('app_select', { p_table: 'businesses' }),
      readTable('salon_settings'),
      readTable('staff'),
      readTable('services'),
      readTable('staff_prices'),
      readTable('products'),
      readTable('clients'),
      readTable('appointments'),
      readTable('sales'),
      readTable('templates'),
      readTable('documents'),
      readTable('outreach'),
      readTable('waitlist'),
      readTable('gift_cards'),
      readTable('members'),
      readTable('invites'),
      readTable('media'),
    ])
  const settings = { data: settingsRows[0] ?? null }
  const staff = { data: staffRows }
  const services = { data: servicesRows }
  const prices = { data: priceRows }
  const products = { data: productRows }
  const clients = { data: clientRows }
  const appointments = { data: appointmentRows }
  const sales = { data: saleRows }
  const templates = { data: templateRows }
  const documents = { data: documentRows }
  const outreach = { data: outreachRows }
  const waitlist = { data: waitRows }
  const gifts = { data: giftRows }
  const members = { data: memberRows }
  const invites = { data: inviteRows }
  const media = { data: mediaRowsRaw }
  const biz = business
  const blank = blankState({ email, name })
  return {
    ...blank,
    demo: Boolean(biz?.demo),
    session: { email, name },
    business: {
      name: String(biz?.name ?? 'Meu salão'),
      phone: String(biz?.phone ?? ''),
      city: String(biz?.city ?? ''),
      openMin: num(biz?.open_min, 480),
      closeMin: num(biz?.close_min, 1200),
      logo: logoOf(biz?.logo),
      slug: String(biz?.slug ?? ''),
      contactWhatsapp: String(biz?.contact_whatsapp ?? ''),
      status: salonStatus(biz?.status),
      trialStartedAt: biz?.trial_started_at ? String(biz.trial_started_at) : null,
      trialEndsAt: biz?.trial_ends_at ? String(biz.trial_ends_at) : null,
      paidUntil: biz?.paid_until ? String(biz.paid_until) : null,
    },
    crm: { ...defaultCrm(), ...((settings.data?.crm as object) ?? {}) },
    loyalty: { ...defaultLoyalty(), ...((settings.data?.loyalty as object) ?? {}) },
    staff: (staff.data ?? []).map((row) => mapStaff(row)),
    services: (services.data ?? []).map((row) => mapService(row)),
    staffPrices: (prices.data ?? []).map((row) => ({
      staffId: String(row.staff_id),
      serviceId: String(row.service_id),
      price: num(row.price),
    })),
    products: (products.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ''),
      price: num(row.price),
      stock: num(row.stock),
    })),
    clients: (clients.data ?? []).map((row) => mapClient(row)),
    appointments: (appointments.data ?? []).map((row) => ({
      id: String(row.id),
      clientId: row.client_id ? String(row.client_id) : null,
      clientName: String(row.client_name ?? ''),
      staffId: String(row.staff_id ?? ''),
      serviceId: String(row.service_id ?? ''),
      date: String(row.date ?? ''),
      start: String(row.start ?? ''),
      status: String(row.status ?? 'booked') as Status,
      notes: String(row.notes ?? ''),
    })),
    sales: (sales.data ?? []).map((row) => ({
      id: String(row.id),
      appointmentId: row.appointment_id ? String(row.appointment_id) : null,
      clientId: row.client_id ? String(row.client_id) : null,
      clientName: String(row.client_name ?? ''),
      staffId: String(row.staff_id ?? ''),
      items: Array.isArray(row.items) ? row.items : [],
      tip: num(row.tip),
      discount: num(row.discount),
      method: (row.method ?? 'pix') as PayMethod,
      total: num(row.total),
      pointsUsed: num(row.points_used),
      pointsEarned: num(row.points_earned),
      creditUsed: num(row.credit_used),
      giftCardId: row.gift_card_id ? String(row.gift_card_id) : null,
      giftUsed: num(row.gift_used),
      commission: num(row.commission),
      refundedAt: String(row.refunded_at ?? ''),
      refundReason: String(row.refund_reason ?? ''),
      createdAt: String(row.created_at ?? ''),
    })),
    templates: (templates.data ?? []).map((row) => ({
      id: String(row.id),
      name: String(row.name ?? ''),
      body: String(row.body ?? ''),
      fields: Array.isArray(row.fields) ? row.fields : [],
    })),
    documents: (documents.data ?? []).map((row) => ({
      id: String(row.id),
      templateId: String(row.template_id ?? ''),
      templateName: String(row.template_name ?? ''),
      body: String(row.body ?? ''),
      clientId: row.client_id ? String(row.client_id) : null,
      clientName: String(row.client_name ?? ''),
      appointmentId: row.appointment_id ? String(row.appointment_id) : null,
      answers: Array.isArray(row.answers) ? row.answers : [],
      signature: String(row.signature ?? ''),
      createdAt: String(row.created_at ?? ''),
      signedAt: String(row.signed_at ?? ''),
    })),
    outreach: (outreach.data ?? []).map((row) => ({
      id: String(row.id),
      clientId: String(row.client_id ?? ''),
      kind: row.kind as State['outreach'][number]['kind'],
      ref: String(row.ref ?? ''),
      at: String(row.at ?? ''),
    })),
    waitlist: (waitlist.data ?? []).map((row) => ({
      id: String(row.id),
      clientId: row.client_id ? String(row.client_id) : null,
      clientName: String(row.client_name ?? ''),
      phone: String(row.phone ?? ''),
      serviceId: String(row.service_id ?? ''),
      staffId: String(row.staff_id ?? ''),
      date: String(row.date ?? ''),
      note: String(row.note ?? ''),
      createdAt: String(row.created_at ?? ''),
    })),
    giftCards: (gifts.data ?? []).map((row) => ({
      id: String(row.id),
      code: String(row.code ?? ''),
      initial: num(row.initial),
      balance: num(row.balance),
      clientId: row.client_id ? String(row.client_id) : null,
      createdAt: String(row.created_at ?? ''),
    })),
    members: mapMembers(members.data as Record<string, unknown>[] | null),
    invites: mapInvites(invites.data as Record<string, unknown>[] | null),
    pendingInvite: null,
    media: mediaRows((media.data ?? []).map((row) => ({
      id: String(row.id ?? ''),
      ownerKind: row.owner_kind,
      ownerId: String(row.owner_id ?? ''),
      kind: row.kind,
      name: String(row.name ?? ''),
      mime: String(row.mime ?? ''),
      createdAt: String(row.created_at ?? ''),
    }))),
  }
}

async function fetchPending(): Promise<PendingInvite | null> {
  if (!getSupabase() || !token()) return null
  const data = await withToken<unknown>('app_pending_invites')
  if (!Array.isArray(data) || !data[0]) return null
  const row = data[0] as Record<string, unknown>
  return {
    id: String(row.id ?? ''),
    businessName: String(row.business_name ?? 'Salão'),
    email: String(row.email ?? ''),
    role: row.role === 'partner' ? 'partner' : 'employee',
    createdAt: String(row.created_at ?? ''),
  }
}

export async function loadAccess() {
  if (!getSupabase() || !businessId) return { members: [] as AccessPerson[], invites: [] as SalonInvite[] }
  const [members, invites] = await Promise.all([readTable('members'), readTable('invites')])
  return {
    members: mapMembers(members),
    invites: mapInvites(invites),
  }
}

export async function pullSalon(userId: string, email: string, name: string) {
  const displayName = name || nameFromEmail(email)
  const found = await findSalon(userId)
  if (!found) {
    return { state: { ...guestState(), session: { email, name: displayName } }, noSalon: true }
  }
  let state = await readState(email, displayName)
  let pending = await fetchPending()
  if (pending && isOwnerHere(state, email) && isBareSalon(state)) {
    const message = await acceptInvite(pending.id)
    if (!message) {
      pending = null
      state = await readState(email, displayName)
    }
  }
  const empty = state.staff.length === 0 && state.clients.length === 0 && state.appointments.length === 0 && state.sales.length === 0
  const ownerHere = isOwnerHere(state, email)
  if (ownerHere && empty && localSalonRaw() && localStorage.getItem('frexa.imported') !== businessId) {
    const local = loadLocal()
    const imported: State = { ...local, session: { email, name: displayName }, pendingInvite: pending }
    await pushSalon(imported)
    localStorage.setItem('frexa.imported', businessId)
    const access = await loadAccess()
    const next = await readState(email, displayName)
    return { state: { ...next, pendingInvite: pending, ...access }, noSalon: false }
  }
  if (ownerHere && empty) {
    const blank = blankState({ email, name: displayName })
    await pushSalon(blank)
    const access = await loadAccess()
    const next = await readState(email, displayName)
    return { state: { ...next, pendingInvite: pending, ...access }, noSalon: false }
  }
  return { state: { ...state, pendingInvite: pending }, noSalon: false }
}

export async function refreshSalon(email: string, name: string) {
  const state = await readState(email, name || nameFromEmail(email))
  return { ...state, pendingInvite: await fetchPending() }
}

export async function pullPublic(slug: string) {
  const supabase = getSupabase()
  const base = guestState()
  if (!supabase) return base
  const normalized = slug.trim().toLowerCase()
  if (!normalized) return null
  const [salon, slots] = await Promise.all([
    supabase.rpc('public_salon', { p_slug: normalized }),
    supabase.rpc('busy_slots', { p_slug: normalized }),
  ])
  fail(salon.error, 'salão')
  fail(slots.error, 'horários')
  if (!salon.data || typeof salon.data !== 'object') return null
  const biz = salon.data as Record<string, unknown>
  const services = Array.isArray(biz.services) ? biz.services : []
  const staff = Array.isArray(biz.staff) ? biz.staff : []
  const prices = Array.isArray(biz.prices) ? biz.prices : []
  return {
    ...base,
    business: {
      ...base.business,
      name: String(biz.name ?? 'Salão'),
      phone: '',
      city: String(biz.city ?? ''),
      openMin: num(biz.open_min, 480),
      closeMin: num(biz.close_min, 1200),
      logo: logoOf(biz.logo),
      slug: String(biz.slug ?? normalized),
      status: 'active',
    },
    services: services.map((row) => mapService(row as Record<string, unknown>)),
    staff: staff.map((row) => {
      const person = row as Record<string, unknown>
      return mapStaff({ ...person, email: '', phone: '', bookable: true })
    }),
    staffPrices: prices.map((row) => {
      const price = row as Record<string, unknown>
      return {
        staffId: String(price.staff_id),
        serviceId: String(price.service_id),
        price: num(price.price),
      }
    }),
    appointments: ((slots.data ?? []) as Record<string, unknown>[]).map((row, index) => ({
      id: `busy_${index}`,
      clientId: null,
      clientName: '',
      staffId: String(row.staff_id ?? ''),
      serviceId: String(row.service_id ?? ''),
      date: String(row.date ?? ''),
      start: String(row.start ?? ''),
      status: String(row.status ?? 'booked') as Status,
      notes: '',
    })),
  } satisfies State
}

export async function bookPublic(input: {
  slug: string
  serviceId: string
  staffId: string
  date: string
  start: string
  name: string
  phone: string
  email: string
}) {
  const supabase = getSupabase()
  if (!supabase) return 'Supabase sem configuração'
  const { data, error } = await supabase.rpc('book_public', {
    p_slug: input.slug,
    p_service_id: input.serviceId,
    p_staff_id: input.staffId,
    p_date: input.date,
    p_start: input.start,
    p_name: input.name,
    p_phone: input.phone,
    p_email: input.email,
  })
  if (error) return error.message
  return { id: String(data) }
}

export async function checkTrialCode(code: string) {
  const supabase = getSupabase()
  if (!supabase) return 'Supabase sem configuração'
  const { data, error } = await supabase.rpc('check_trial_code', { p_code: code })
  if (error) return error.message
  return typeof data === 'string' && data ? data : null
}

export async function saveSalonProfile(patch: { name: string; city: string; contactWhatsapp: string; slug: string }) {
  if (!getSupabase() || !businessId) return 'Supabase sem configuração'
  try {
    await withToken('app_update_business', {
      p_patch: {
        name: patch.name,
        city: patch.city,
        contact_whatsapp: patch.contactWhatsapp,
        slug: patch.slug.trim().toLowerCase(),
      },
    })
    return null
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Não consegui gravar o salão'
    if (/duplicate|unique|endereço/i.test(message)) return 'Esse endereço já está em uso. Escolha outro.'
    return message
  }
}

export async function loadLab() {
  if (!getSupabase() || !token()) return { lab: false, whatsapp: '' }
  try {
    const [lab, phone] = await Promise.all([
      withToken<boolean>('app_is_operator'),
      withToken<string>('app_whatsapp'),
    ])
    return { lab: lab === true, whatsapp: typeof phone === 'string' ? phone : '' }
  } catch {
    return { lab: false, whatsapp: '' }
  }
}

export type TrialRosterRow = {
  business_id: string
  salon_name: string
  slug: string
  contact_whatsapp: string
  status: string
  owner_name: string
  owner_email: string
  trial_code: string
  prospect_name: string
  prospect_whatsapp: string
  trial_started_at: string | null
  trial_ends_at: string | null
  trial_day: number | null
  paid_until: string | null
  converted: boolean
  staff_count: number
  client_count: number
  appointment_count: number
  sale_count: number
  notice: string
  last_activated_by: string
  last_activated_at: string | null
  monthly_price_cents: number | null
  founder: boolean
}

export type OpenTrialInvite = {
  code: string
  prospect_name: string
  prospect_whatsapp: string
  created_at: string
  expires_at: string
  created_by: string
  expired: boolean
}

export async function loadTrialRoster() {
  if (!getSupabase()) return { error: 'Supabase sem configuração', rows: [] as TrialRosterRow[] }
  try {
    const data = await withToken<TrialRosterRow[] | null>('app_lab_roster')
    return { error: null, rows: data ?? [] }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não consegui ler o piloto', rows: [] as TrialRosterRow[] }
  }
}

export async function loadOpenTrialInvites() {
  if (!getSupabase()) return { error: 'Supabase sem configuração', rows: [] as OpenTrialInvite[] }
  try {
    const data = await withToken<OpenTrialInvite[] | null>('app_lab_open_invites')
    return { error: null, rows: data ?? [] }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não consegui ler os convites', rows: [] as OpenTrialInvite[] }
  }
}

export { PILOT_MONITOR_EMAIL, isPilotMonitor } from './trial'

export type PilotInviteRow = {
  prospect_name: string
  code: string
  status: string
  used_at: string | null
  business_name: string
}

export type PilotTrialRow = {
  business_id: string
  business_name: string
  owner_name: string
  owner_email: string
  trial_started_at: string | null
  trial_ends_at: string | null
  days_remaining: number | null
  founder: boolean
  status: string
  trial_day: number | null
  notice: string
  urgent: boolean
}

export type PilotAccountRow = {
  email: string
  name: string
  role: string
  created_at: string
  business_name: string
}

export type PilotBusinessRow = {
  name: string
  status: string
  created_at: string
  owner_name: string
  owner_email: string
}

export type PilotMonitor = {
  invites: PilotInviteRow[]
  trials: PilotTrialRow[]
  accounts: PilotAccountRow[]
  businesses: PilotBusinessRow[]
}

function asRecord(value: unknown) {
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as Record<string, unknown>
    } catch {
      return {}
    }
  }
  if (!value || typeof value !== 'object') return {}
  return value as Record<string, unknown>
}

function asRows<T>(value: unknown) {
  return Array.isArray(value) ? value as T[] : []
}

export async function createMonitorInvite(name: string, expiresOn: string) {
  if (!getSupabase()) return { error: 'Supabase sem configuração', code: '' }
  try {
    const data = await withToken<string>('app_monitor_create_invite', {
      p_prospect_name: name,
      p_expires_on: expiresOn,
    })
    return { error: null, code: String(data ?? '') }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não consegui gerar o código', code: '' }
  }
}

export async function loadPilotMonitor() {
  if (!getSupabase()) return { error: 'Supabase sem configuração', data: null as PilotMonitor | null }
  try {
    const data = await withToken<PilotMonitor | string | null>('app_monitor_pilot')
    const doc = asRecord(data)
    return {
      error: null,
      data: {
        invites: asRows<PilotInviteRow>(doc.invites),
        trials: asRows<PilotTrialRow>(doc.trials),
        accounts: asRows<PilotAccountRow>(doc.accounts),
        businesses: asRows<PilotBusinessRow>(doc.businesses),
      },
    }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não consegui ler o painel do administrador', data: null as PilotMonitor | null }
  }
}

export async function createTrialInvite(name: string, whatsapp: string) {
  if (!getSupabase()) return { error: 'Supabase sem configuração', code: '' }
  try {
    const data = await withToken<string>('app_lab_create_invite', {
      p_prospect_name: name,
      p_prospect_whatsapp: whatsapp,
      p_days: 14,
    })
    return { error: null, code: String(data ?? '') }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Não consegui criar o convite', code: '' }
  }
}

export async function activateTrialSalon(
  businessIdToActivate: string,
  paidUntil: string,
  planLabel: string,
  monthlyPriceCents: number,
  founder: boolean,
) {
  if (!getSupabase()) return 'Supabase sem configuração'
  try {
    await withToken('app_lab_activate', {
      p_business_id: businessIdToActivate,
      p_paid_until: paidUntil,
      p_plan_label: planLabel,
      p_monthly_price_cents: monthlyPriceCents,
      p_founder: founder,
    })
    return null
  } catch (error) {
    return error instanceof Error ? error.message : 'Não consegui ativar o salão'
  }
}

export async function createInvite(email: string, role: 'partner' | 'employee') {
  if (!getSupabase()) return 'Os convites funcionam com o salão no Supabase.'
  try {
    await withToken('app_create_invite', { p_email: email, p_role: role })
    return null
  } catch (error) {
    return error instanceof Error ? error.message : 'Não consegui convidar'
  }
}

export async function revokeInvite(id: string) {
  if (!getSupabase()) return 'Supabase sem configuração'
  try {
    await withToken('app_revoke_invite', { p_id: id })
    return null
  } catch (error) {
    return error instanceof Error ? error.message : 'Não consegui cancelar o convite'
  }
}

export async function removeMember(userId: string) {
  if (!getSupabase()) return 'Supabase sem configuração'
  try {
    await withToken('app_remove_member', { p_user_id: userId })
    return null
  } catch (error) {
    return error instanceof Error ? error.message : 'Não consegui remover o acesso'
  }
}

export async function acceptInvite(id: string) {
  if (!getSupabase()) return 'Supabase sem configuração'
  try {
    const data = await withToken<string>('app_accept_invite', { p_id: id })
    businessId = String(data ?? '')
    return null
  } catch (error) {
    return error instanceof Error ? error.message : 'Não consegui aceitar o convite'
  }
}

export async function renameMe(name: string) {
  if (!getSupabase() || !token()) return
  await withToken('app_rename', { p_name: name })
}

function friendly(message: string) {
  const msg = message.toLowerCase()
  if (msg.includes('incorretos')) return 'E-mail ou senha incorretos.'
  if (msg.includes('já tem conta')) return 'Este e-mail já tem conta. Entre com a senha.'
  if (msg.includes('pelo menos 6')) return 'A senha precisa de pelo menos 6 caracteres.'
  return message
}

async function openSession(payload: SessionPayload | null) {
  if (!payload?.token || !payload.user_id) throw new Error('Não consegui abrir a sessão')
  rememberSession(payload)
  notifySession({ id: payload.user_id, email: payload.email, name: payload.name || nameFromEmail(payload.email) }, 'SIGNED_IN')
}

export async function signInWithPassword(email: string, password: string) {
  if (!getSupabase()) return 'Supabase sem configuração'
  try {
    const data = await rpc<SessionPayload>('app_login', { p_email: email.trim().toLowerCase(), p_password: password })
    await openSession(data)
    return null
  } catch (error) {
    return friendly(error instanceof Error ? error.message : 'Não consegui entrar')
  }
}

export async function signUpWithPassword(email: string, password: string, trialCode = '') {
  if (!getSupabase()) return { error: 'Supabase sem configuração', needsEmailConfirm: false }
  const code = trialCode.trim()
  try {
    const data = await rpc<SessionPayload>('app_register', {
      p_email: email.trim().toLowerCase(),
      p_password: password,
      p_name: nameFromEmail(email),
      p_code: code,
    })
    await openSession(data)
    return { error: null, needsEmailConfirm: false }
  } catch (error) {
    return { error: friendly(error instanceof Error ? error.message : 'Não consegui criar a conta'), needsEmailConfirm: false }
  }
}

export async function requestPasswordReset(email: string) {
  void email
  return 'A troca de senha não usa e-mail. Entre em Ajustes com a senha atual, ou peça uma senha nova ao dono do salão ou à Evolua Lab.'
}

export async function updateOwnPassword(password: string, current = '') {
  if (!getSupabase()) return 'Supabase sem configuração'
  try {
    await withToken('app_change_password', { p_current: current, p_next: password })
    return null
  } catch (error) {
    return friendly(error instanceof Error ? error.message : 'Não consegui trocar a senha')
  }
}

export async function signOutRemote() {
  const current = token()
  if (getSupabase() && current) {
    try {
      await rpc('app_logout', { p_token: current })
    } catch {
      /* sair no navegador mesmo se a sessão já tiver vencido */
    }
  }
  rememberSession(null)
  notifySession(null, 'SIGNED_OUT')
}

export function schedulePush(state: State) {
  latest = state
  window.clearTimeout(timer)
  timer = window.setTimeout(() => {
    void flush()
  }, 500)
}

async function flush() {
  if (writing) return
  writing = true
  try {
    while (latest) {
      const next = latest
      latest = null
      await pushSalon(next)
    }
    reportError('')
  } catch (error) {
    reportError(error instanceof Error ? error.message : 'Não consegui gravar no Supabase')
  } finally {
    writing = false
    if (latest) void flush()
  }
}

export async function pushSalon(state: State) {
  if (!getSupabase() || !businessId || !state.session || !token()) return
  const bid = businessId
  await withToken('app_update_business', {
    p_patch: {
      name: state.business.name,
      phone: state.business.phone,
      city: state.business.city,
      open_min: state.business.openMin,
      close_min: state.business.closeMin,
      logo: state.business.logo,
      demo: state.demo,
      slug: state.business.slug.trim().toLowerCase(),
      contact_whatsapp: state.business.contactWhatsapp,
    },
  })
  await withToken('app_save_settings', { p_crm: state.crm, p_loyalty: state.loyalty })
  await syncRows(
    'staff',
    state.staff.map((person) => ({
      business_id: bid,
      id: person.id,
      name: person.name,
      role: person.role,
      color: person.color,
      email: person.email,
      phone: person.phone,
      bookable: person.bookable,
      work_start: person.workStart,
      work_end: person.workEnd,
      commission_percent: person.commissionPercent,
    })),
  )
  await syncRows(
    'services',
    state.services.map((service) => ({
      business_id: bid,
      id: service.id,
      name: service.name,
      category: service.category,
      minutes: service.minutes,
      price: service.price,
      return_days: service.returnDays,
    })),
  )
  await withToken('app_sync_prices', {
    p_rows: state.staffPrices.map((row) => ({
      staff_id: row.staffId,
      service_id: row.serviceId,
      price: row.price,
    })),
  })
  await syncRows(
    'products',
    state.products.map((product: Product) => ({
      business_id: bid,
      id: product.id,
      name: product.name,
      price: product.price,
      stock: product.stock,
    })),
  )
  await syncRows(
    'clients',
    state.clients.map((client) => ({
      business_id: bid,
      id: client.id,
      name: client.name,
      email: client.email,
      phone: client.phone,
      notes: client.notes,
      birthday: client.birthday,
      allergies: client.allergies,
      points: client.points,
      credit: client.credit,
      created_at: client.createdAt,
    })),
  )
  await syncRows(
    'appointments',
    state.appointments.map((appt: Appointment) => ({
      business_id: bid,
      id: appt.id,
      client_id: appt.clientId,
      client_name: appt.clientName,
      staff_id: appt.staffId,
      service_id: appt.serviceId,
      date: appt.date,
      start: appt.start,
      status: appt.status,
      notes: appt.notes,
    })),
  )
  await syncRows(
    'sales',
    state.sales.map((sale: Sale) => ({
      business_id: bid,
      id: sale.id,
      appointment_id: sale.appointmentId,
      client_id: sale.clientId,
      client_name: sale.clientName,
      staff_id: sale.staffId,
      items: sale.items,
      tip: sale.tip,
      discount: sale.discount,
      method: sale.method,
      total: sale.total,
      points_used: sale.pointsUsed,
      points_earned: sale.pointsEarned,
      credit_used: sale.creditUsed,
      gift_card_id: sale.giftCardId,
      gift_used: sale.giftUsed,
      commission: sale.commission,
      refunded_at: sale.refundedAt,
      refund_reason: sale.refundReason,
      created_at: sale.createdAt,
    })),
  )
  await syncRows(
    'templates',
    state.templates.map((item) => ({
      business_id: bid,
      id: item.id,
      name: item.name,
      body: item.body,
      fields: item.fields,
    })),
  )
  await syncRows(
    'documents',
    state.documents.map((doc) => ({
      business_id: bid,
      id: doc.id,
      template_id: doc.templateId,
      template_name: doc.templateName,
      body: doc.body,
      client_id: doc.clientId,
      client_name: doc.clientName,
      appointment_id: doc.appointmentId,
      answers: doc.answers,
      signature: doc.signature,
      created_at: doc.createdAt,
      signed_at: doc.signedAt,
    })),
  )
  await syncRows(
    'outreach',
    state.outreach.map((item) => ({
      business_id: bid,
      id: item.id,
      client_id: item.clientId,
      kind: item.kind,
      ref: item.ref,
      at: item.at,
    })),
  )
  await syncRows(
    'waitlist',
    state.waitlist.map((item) => ({
      business_id: bid,
      id: item.id,
      client_id: item.clientId,
      client_name: item.clientName,
      phone: item.phone,
      service_id: item.serviceId,
      staff_id: item.staffId,
      date: item.date,
      note: item.note,
      created_at: item.createdAt,
    })),
  )
  await syncRows(
    'gift_cards',
    state.giftCards.map((card: GiftCard) => ({
      business_id: bid,
      id: card.id,
      code: card.code,
      initial: card.initial,
      balance: card.balance,
      client_id: card.clientId,
      created_at: card.createdAt,
    })),
  )
  await syncRows(
    'media',
    state.media.map((item) => ({
      business_id: bid,
      id: item.id,
      owner_kind: item.ownerKind,
      owner_id: item.ownerId,
      kind: item.kind,
      name: item.name,
      mime: item.mime,
      created_at: item.createdAt,
    })),
  )
}

export function watchAuth(onSession: SessionListener) {
  if (!getSupabase()) return () => {}
  listeners.add(onSession)
  const epoch = sessionEpoch
  void (async () => {
    const current = token()
    if (!current) {
      if (epoch !== sessionEpoch || !listeners.has(onSession)) return
      onSession(null, 'INITIAL')
      return
    }
    try {
      const data = await rpc<SessionPayload | null>('app_session', { p_token: current })
      if (epoch !== sessionEpoch || !listeners.has(onSession)) return
      if (!data?.user_id) {
        rememberSession(null)
        onSession(null, 'INITIAL')
        return
      }
      businessId = data.business_id ? String(data.business_id) : ''
      onSession({ id: data.user_id, email: data.email, name: data.name || nameFromEmail(data.email) }, 'INITIAL')
    } catch {
      if (epoch !== sessionEpoch || !listeners.has(onSession)) return
      onSession(null, 'INITIAL')
    }
  })()
  return () => listeners.delete(onSession)
}
