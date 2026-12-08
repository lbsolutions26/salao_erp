import { defaultCrm, defaultLoyalty } from './crm'
import { nameFromEmail } from './format'
import { loadLocal, localSalonRaw } from './local'
import { blankState, freshId, guestState } from './seed'
import { getSupabase } from './supabase'
import type { Appointment, Client, GiftCard, PayMethod, Product, Sale, Service, Staff, State, Status } from './types'

let businessId = ''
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

async function ensureSalon(userId: string) {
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
  const member = await supabase.from('members').insert({ user_id: userId, business_id: id, role: 'owner' })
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
    color: String(row.color ?? '#6d4aff'),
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
  const [business, settings, staff, services, prices, products, clients, appointments, sales, templates, documents, outreach, waitlist, gifts] =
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
    ])
  for (const result of [business, settings, staff, services, prices, products, clients, appointments, sales, templates, documents, outreach, waitlist, gifts]) {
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
  }
}

export async function pullSalon(userId: string, email: string, name: string) {
  await ensureSalon(userId)
  const state = await readState(email, name || nameFromEmail(email))
  const empty = state.staff.length === 0 && state.clients.length === 0 && state.appointments.length === 0 && state.sales.length === 0
  if (empty && localSalonRaw() && localStorage.getItem('frexa.imported') !== businessId) {
    const local = loadLocal()
    const imported: State = { ...local, session: { email, name: name || nameFromEmail(email) } }
    await pushSalon(imported)
    localStorage.setItem('frexa.imported', businessId)
    return imported
  }
  if (empty) {
    const blank = blankState({ email, name: name || nameFromEmail(email) })
    await pushSalon(blank)
    return blank
  }
  return state
}

export async function pullPublic() {
  const supabase = getSupabase()
  const base = guestState()
  if (!supabase) return base
  const [business, services, staff, prices, slots] = await Promise.all([
    supabase.from('businesses').select('name,phone,city,open_min,close_min').limit(1).maybeSingle(),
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

export async function sendEmailCode(email: string) {
  const supabase = getSupabase()
  if (!supabase) return 'Supabase sem configuração'
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
      emailRedirectTo: window.location.origin,
    },
  })
  return error ? error.message : null
}

export async function confirmEmailCode(email: string, code: string) {
  const supabase = getSupabase()
  if (!supabase) return 'Supabase sem configuração'
  const { error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' })
  return error ? error.message : null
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
}

export function watchAuth(onSession: (user: { id: string; email: string } | null) => void) {
  const supabase = getSupabase()
  if (!supabase) return () => {}
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => {
      if (!session?.user) onSession(null)
      else onSession({ id: session.user.id, email: session.user.email ?? '' })
    }, 0)
  })
  return () => data.subscription.unsubscribe()
}
