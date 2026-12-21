import { defaultCrm, defaultLoyalty } from './crm'
import { logoOf } from './logo'
import { bindMediaBusiness, mediaRows } from './mediaFiles'
import { BRAND_COLOR, nameFromEmail } from './format'
import { loadLocal, localSalonRaw } from './local'
import { blankState, freshId, guestState } from './seed'
import { getSupabase } from './supabase'
import type { AccessPerson, Appointment, Client, GiftCard, PayMethod, PendingInvite, Product, Sale, SalonInvite, Service, Staff, State, Status } from './types'

let businessId = ''
bindMediaBusiness(() => businessId)
let latest: State | null = null
let timer = 0
let writing = false
let reportError = (_message: string) => {}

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
  const supabase = getSupabase()
  if (!supabase || !businessId) return
  if (rows.length) {
    const { error } = await supabase.from(table).upsert(rows, { onConflict: 'business_id,id' })
    fail(error, table)
  }
  const { data, error } = await supabase.from(table).select('id').eq('business_id', businessId)
  fail(error, table)
  const keep = new Set(rows.map((row) => String(row.id)))
  const remove = (data ?? []).map((row) => String(row.id)).filter((id) => !keep.has(id))
  if (remove.length) {
    const { error: deleteError } = await supabase.from(table).delete().eq('business_id', businessId).in('id', remove)
    fail(deleteError, table)
  }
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

async function fillMemberEmail(userId: string, email: string) {
  const supabase = getSupabase()
  const mail = email.trim().toLowerCase()
  if (!supabase || !mail) return
  const { error } = await supabase.from('members').update({ email: mail }).eq('user_id', userId).eq('email', '')
  fail(error, 'members')
}

function isOwnerHere(state: State, email: string) {
  const mail = email.trim().toLowerCase()
  return state.members.some((person) => person.email.toLowerCase() === mail && person.role === 'owner')
}

async function ensureSalon(userId: string, email = '') {
  const supabase = getSupabase()
  if (!supabase) throw new Error('Supabase sem configuração')
  const found = await supabase.from('members').select('business_id').eq('user_id', userId).maybeSingle()
  fail(found.error, 'members')
  if (found.data?.business_id) {
    businessId = found.data.business_id
    return
  }
  const id = freshId()
  const created = await supabase.from('businesses').insert({ id, name: 'Meu salão', phone: '', city: '', open_min: 480, close_min: 1200, demo: false })
  fail(created.error, 'businesses')
  const member = await supabase.from('members').insert({
    user_id: userId,
    business_id: id,
    role: 'owner',
    email: email.toLowerCase(),
    name: '',
  })
  fail(member.error, 'members')
  const settings = await supabase.from('salon_settings').insert({ business_id: id, crm: {}, loyalty: {} })
  fail(settings.error, 'salon_settings')
  businessId = id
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

async function readState(email: string, name: string): Promise<State> {
  const supabase = getSupabase()
  if (!supabase || !businessId) return guestState()
  const bid = businessId
  const [business, settings, staff, services, prices, products, clients, appointments, sales, templates, documents, outreach, waitlist, gifts, members, invites, media] =
    await Promise.all([
      supabase.from('businesses').select('*').eq('id', bid).maybeSingle(),
      supabase.from('salon_settings').select('*').eq('business_id', bid).maybeSingle(),
      supabase.from('staff').select('*').eq('business_id', bid),
      supabase.from('services').select('*').eq('business_id', bid),
      supabase.from('staff_prices').select('*').eq('business_id', bid),
      supabase.from('products').select('*').eq('business_id', bid),
      supabase.from('clients').select('*').eq('business_id', bid),
      supabase.from('appointments').select('*').eq('business_id', bid),
      supabase.from('sales').select('*').eq('business_id', bid),
      supabase.from('templates').select('*').eq('business_id', bid),
      supabase.from('documents').select('*').eq('business_id', bid),
      supabase.from('outreach').select('*').eq('business_id', bid),
      supabase.from('waitlist').select('*').eq('business_id', bid),
      supabase.from('gift_cards').select('*').eq('business_id', bid),
      supabase.from('members').select('*').eq('business_id', bid),
      supabase.from('invites').select('*').eq('business_id', bid).is('accepted_at', null),
      supabase.from('media').select('*').eq('business_id', bid),
    ])
  for (const result of [business, settings, staff, services, prices, products, clients, appointments, sales, templates, documents, outreach, waitlist, gifts, members, invites, media]) {
    fail(result.error, 'leitura')
  }
  const biz = business.data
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
  const supabase = getSupabase()
  if (!supabase) return null
  const { data, error } = await supabase.rpc('my_pending_invites')
  if (error || !Array.isArray(data) || !data[0]) return null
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
  const supabase = getSupabase()
  if (!supabase || !businessId) return { members: [] as AccessPerson[], invites: [] as SalonInvite[] }
  const [members, invites] = await Promise.all([
    supabase.from('members').select('*').eq('business_id', businessId),
    supabase.from('invites').select('*').eq('business_id', businessId).is('accepted_at', null),
  ])
  fail(members.error, 'acessos')
  fail(invites.error, 'convites')
  return {
    members: mapMembers(members.data as Record<string, unknown>[] | null),
    invites: mapInvites(invites.data as Record<string, unknown>[] | null),
  }
}

export async function pullSalon(userId: string, email: string, name: string) {
  const displayName = name || nameFromEmail(email)
  await ensureSalon(userId, email)
  await fillMemberEmail(userId, email)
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
    return { ...imported, ...access }
  }
  if (ownerHere && empty) {
    const blank = blankState({ email, name: displayName })
    await pushSalon(blank)
    const access = await loadAccess()
    return { ...blank, pendingInvite: pending, ...access }
  }
  return { ...state, pendingInvite: pending }
}

export async function refreshSalon(email: string, name: string) {
  const state = await readState(email, name || nameFromEmail(email))
  return { ...state, pendingInvite: await fetchPending() }
}

export async function pullPublic() {
  const supabase = getSupabase()
  const base = guestState()
  if (!supabase) return base
  const [business, services, staff, prices, slots] = await Promise.all([
    supabase.from('businesses').select('name,phone,city,open_min,close_min,logo').limit(1).maybeSingle(),
    supabase.from('services').select('*'),
    supabase.from('staff').select('*').eq('bookable', true),
    supabase.from('staff_prices').select('*'),
    supabase.rpc('busy_slots'),
  ])
  fail(business.error, 'salão')
  fail(services.error, 'serviços')
  fail(staff.error, 'equipe')
  fail(prices.error, 'preços')
  fail(slots.error, 'horários')
  const biz = business.data
  return {
    ...base,
    business: {
      name: String(biz?.name ?? 'Salão'),
      phone: String(biz?.phone ?? ''),
      city: String(biz?.city ?? ''),
      openMin: num(biz?.open_min, 480),
      closeMin: num(biz?.close_min, 1200),
      logo: logoOf(biz?.logo),
    },
    services: (services.data ?? []).map((row) => mapService(row)),
    staff: (staff.data ?? []).map((row) => mapStaff(row)),
    staffPrices: (prices.data ?? []).map((row) => ({
      staffId: String(row.staff_id),
      serviceId: String(row.service_id),
      price: num(row.price),
    })),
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

function rpcError(error: { message: string } | null) {
  return error ? error.message : null
}

export async function createInvite(email: string, role: 'partner' | 'employee') {
  const supabase = getSupabase()
  if (!supabase) return 'Os convites funcionam com o salão no Supabase.'
  const { error } = await supabase.rpc('create_invite', { p_email: email, p_role: role })
  return rpcError(error)
}

export async function revokeInvite(id: string) {
  const supabase = getSupabase()
  if (!supabase) return 'Supabase sem configuração'
  const { error } = await supabase.rpc('revoke_invite', { p_id: id })
  return rpcError(error)
}

export async function removeMember(userId: string) {
  const supabase = getSupabase()
  if (!supabase) return 'Supabase sem configuração'
  const { error } = await supabase.rpc('remove_member', { p_user_id: userId })
  return rpcError(error)
}

export async function acceptInvite(id: string) {
  const supabase = getSupabase()
  if (!supabase) return 'Supabase sem configuração'
  const { data, error } = await supabase.rpc('accept_invite', { p_id: id })
  if (error) return error.message
  businessId = String(data ?? '')
  return null
}

export async function renameMe(name: string) {
  const supabase = getSupabase()
  if (!supabase) return
  const { data } = await supabase.auth.getUser()
  const id = data.user?.id
  if (!id) return
  await supabase.from('members').update({ name }).eq('user_id', id)
}

function authMessage(error: { message: string; code?: string } | null) {
  if (!error) return null
  const code = error.code || ''
  const msg = error.message.toLowerCase()
  if (code === 'invalid_credentials' || msg.includes('invalid login credentials')) return 'E-mail ou senha incorretos.'
  if (code === 'email_not_confirmed' || msg.includes('email not confirmed')) {
    return 'Confirme o e-mail antes de entrar. Olhe a caixa de entrada e o spam.'
  }
  if (code === 'user_already_exists' || msg.includes('user already registered') || msg.includes('already been registered')) {
    return 'Este e-mail já tem conta. Entre com a senha. Se ela ainda não foi criada, use Esqueci a senha.'
  }
  if (msg.includes('password') && (msg.includes('at least') || msg.includes('6'))) return 'A senha precisa de pelo menos 6 caracteres.'
  if (code === 'over_email_send_rate_limit' || msg.includes('email rate limit')) {
    return 'O envio de e-mail do Supabase pausou por cerca de 1 hora. Entrar com senha não usa e-mail. Se a conta ainda não tem senha, espere e use Esqueci a senha uma vez.'
  }
  return error.message
}

export async function signInWithPassword(email: string, password: string) {
  const supabase = getSupabase()
  if (!supabase) return 'Supabase sem configuração'
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  return authMessage(error)
}

const CONFIRM_EMAIL_REDIRECT = 'https://studioevo-erp.vercel.app'

export async function signUpWithPassword(email: string, password: string) {
  const supabase = getSupabase()
  if (!supabase) return { error: 'Supabase sem configuração', needsEmailConfirm: false }
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: CONFIRM_EMAIL_REDIRECT },
  })
  if (error) return { error: authMessage(error), needsEmailConfirm: false }
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return {
      error: 'Este e-mail já tem conta. Entre com a senha. Se ela ainda não foi criada, use Esqueci a senha.',
      needsEmailConfirm: false,
    }
  }
  return { error: null, needsEmailConfirm: !data.session }
}

export async function requestPasswordReset(email: string) {
  const supabase = getSupabase()
  if (!supabase) return 'Supabase sem configuração'
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
  return authMessage(error)
}

export async function updateOwnPassword(password: string) {
  const supabase = getSupabase()
  if (!supabase) return 'Supabase sem configuração'
  const { error } = await supabase.auth.updateUser({ password })
  return authMessage(error)
}

export async function signOutRemote() {
  const supabase = getSupabase()
  if (!supabase) return
  await supabase.auth.signOut()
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
  const supabase = getSupabase()
  if (!supabase || !businessId || !state.session) return
  const bid = businessId
  const business = await supabase
    .from('businesses')
    .update({
      name: state.business.name,
      phone: state.business.phone,
      city: state.business.city,
      open_min: state.business.openMin,
      close_min: state.business.closeMin,
      logo: state.business.logo,
      demo: state.demo,
    })
    .eq('id', bid)
  fail(business.error, 'salão')
  const settings = await supabase.from('salon_settings').upsert({
    business_id: bid,
    crm: state.crm,
    loyalty: state.loyalty,
  })
  fail(settings.error, 'ajustes')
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
  const priceRows = state.staffPrices.map((row) => ({
    business_id: bid,
    staff_id: row.staffId,
    service_id: row.serviceId,
    price: row.price,
  }))
  if (priceRows.length) {
    const { error } = await supabase.from('staff_prices').upsert(priceRows, { onConflict: 'business_id,staff_id,service_id' })
    fail(error, 'staff_prices')
  }
  const { data: currentPrices, error: priceRead } = await supabase.from('staff_prices').select('staff_id,service_id').eq('business_id', bid)
  fail(priceRead, 'staff_prices')
  const keepPrices = new Set(state.staffPrices.map((row) => `${row.staffId}:${row.serviceId}`))
  for (const row of currentPrices ?? []) {
    if (keepPrices.has(`${row.staff_id}:${row.service_id}`)) continue
    const { error } = await supabase.from('staff_prices').delete().eq('business_id', bid).eq('staff_id', row.staff_id).eq('service_id', row.service_id)
    fail(error, 'staff_prices')
  }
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

export function watchAuth(onSession: (user: { id: string; email: string } | null, event: string) => void) {
  const supabase = getSupabase()
  if (!supabase) return () => {}
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    window.setTimeout(() => {
      if (!session?.user) onSession(null, event)
      else onSession({ id: session.user.id, email: session.user.email ?? '' }, event)
    }, 0)
  })
  return () => data.subscription.unsubscribe()
}
