// Conta fictícia Studio Bella Demo no Supabase ao vivo.
// Cria o usuário já confirmado pela Admin API e preenche o salão.
// Não aplica a migration do teste grátis e não cria coluna nova.
//
// Uso: SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/seed-demo.ts
// A URL e a chave anon saem do .env.

import { readFileSync } from 'node:fs'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const DEMO_EMAIL = 'demonstracao@evolualab.com.br'
const DEMO_PASSWORD = 'EvoluaDemo#2026'
const DEMO_SLUG = 'studio-bella-demo'
const DEMO_NAME = 'Studio Bella Demo'
const DEMO_WHATSAPP = '5555999999999'
const DEMO_CITY = 'Porto Alegre'
const OPEN_MIN = 9 * 60
const CLOSE_MIN = 19 * 60
const EXISTING_SALON = 'Estúdio Illumina'

type ServiceRow = { id: string; name: string; category: string; minutes: number; price: number }
type StaffRow = { id: string; name: string; role: string; color: string }
type ClientRow = { id: string; name: string; phone: string }
type ApptRow = {
  id: string
  clientId: string
  staffId: string
  serviceId: string
  date: string
  start: string
  status: 'booked' | 'confirmed' | 'completed' | 'cancelled'
  notes: string
}

const services: ServiceRow[] = [
  { id: 'srv_corte_f', name: 'Corte feminino', category: 'Cabelo', minutes: 60, price: 140 },
  { id: 'srv_escova', name: 'Escova', category: 'Cabelo', minutes: 45, price: 90 },
  { id: 'srv_coloracao', name: 'Coloração', category: 'Cabelo', minutes: 120, price: 280 },
  { id: 'srv_manicure', name: 'Manicure', category: 'Unhas', minutes: 45, price: 50 },
  { id: 'srv_pedicure', name: 'Pedicure', category: 'Unhas', minutes: 50, price: 60 },
  { id: 'srv_sobrancelha', name: 'Sobrancelha', category: 'Estética', minutes: 30, price: 40 },
]

const staff: StaffRow[] = [
  { id: 'stf_camila', name: 'Camila Rocha', role: 'Cabeleireira', color: '#c45c26' },
  { id: 'stf_beatriz', name: 'Beatriz Nunes', role: 'Colorista', color: '#2f6f4e' },
  { id: 'stf_larissa', name: 'Larissa Pinto', role: 'Manicure', color: '#8a4b6b' },
  { id: 'stf_helena', name: 'Helena Duarte', role: 'Esteticista', color: '#3d5a80' },
]

const clients: ClientRow[] = [
  { id: 'cli_demo_01', name: 'Marina Alves', phone: '55 99999-1001' },
  { id: 'cli_demo_02', name: 'Juliana Costa', phone: '55 99999-1002' },
  { id: 'cli_demo_03', name: 'Fernanda Ribeiro', phone: '55 99999-1003' },
  { id: 'cli_demo_04', name: 'Patricia Mendes', phone: '55 99999-1004' },
  { id: 'cli_demo_05', name: 'Aline Souza', phone: '55 99999-1005' },
  { id: 'cli_demo_06', name: 'Bruna Carvalho', phone: '55 99999-1006' },
  { id: 'cli_demo_07', name: 'Tatiane Lopes', phone: '55 99999-1007' },
  { id: 'cli_demo_08', name: 'Renata Ferreira', phone: '55 99999-1008' },
  { id: 'cli_demo_09', name: 'Vanessa Dias', phone: '55 99999-1009' },
  { id: 'cli_demo_10', name: 'Carla Nogueira', phone: '55 99999-1010' },
  { id: 'cli_demo_11', name: 'Simone Araujo', phone: '55 99999-1011' },
  { id: 'cli_demo_12', name: 'Luciana Barbosa', phone: '55 99999-1012' },
]

const appointments: ApptRow[] = [
  { id: 'apt_demo_01', clientId: 'cli_demo_01', staffId: 'stf_camila', serviceId: 'srv_corte_f', date: '2026-12-26', start: '09:00', status: 'completed', notes: 'Corte em camadas.' },
  { id: 'apt_demo_02', clientId: 'cli_demo_02', staffId: 'stf_camila', serviceId: 'srv_escova', date: '2026-12-26', start: '14:00', status: 'confirmed', notes: '' },
  { id: 'apt_demo_03', clientId: 'cli_demo_03', staffId: 'stf_camila', serviceId: 'srv_coloracao', date: '2026-12-28', start: '11:00', status: 'booked', notes: 'Quer um tom mais fechado.' },
  { id: 'apt_demo_04', clientId: 'cli_demo_04', staffId: 'stf_camila', serviceId: 'srv_corte_f', date: '2026-12-30', start: '16:00', status: 'confirmed', notes: '' },
  { id: 'apt_demo_05', clientId: 'cli_demo_05', staffId: 'stf_beatriz', serviceId: 'srv_coloracao', date: '2026-12-26', start: '10:30', status: 'completed', notes: 'Retoque de raiz.' },
  { id: 'apt_demo_06', clientId: 'cli_demo_06', staffId: 'stf_beatriz', serviceId: 'srv_corte_f', date: '2026-12-28', start: '09:00', status: 'confirmed', notes: '' },
  { id: 'apt_demo_07', clientId: 'cli_demo_07', staffId: 'stf_beatriz', serviceId: 'srv_escova', date: '2026-12-29', start: '15:00', status: 'booked', notes: '' },
  { id: 'apt_demo_08', clientId: 'cli_demo_08', staffId: 'stf_beatriz', serviceId: 'srv_coloracao', date: '2027-01-01', start: '13:00', status: 'confirmed', notes: '' },
  { id: 'apt_demo_09', clientId: 'cli_demo_09', staffId: 'stf_larissa', serviceId: 'srv_manicure', date: '2026-12-26', start: '15:00', status: 'booked', notes: '' },
  { id: 'apt_demo_10', clientId: 'cli_demo_10', staffId: 'stf_larissa', serviceId: 'srv_pedicure', date: '2026-12-28', start: '14:00', status: 'confirmed', notes: '' },
  { id: 'apt_demo_11', clientId: 'cli_demo_11', staffId: 'stf_larissa', serviceId: 'srv_manicure', date: '2026-12-29', start: '09:00', status: 'cancelled', notes: 'Cliente desmarcou.' },
  { id: 'apt_demo_12', clientId: 'cli_demo_12', staffId: 'stf_larissa', serviceId: 'srv_pedicure', date: '2026-12-31', start: '10:00', status: 'booked', notes: '' },
  { id: 'apt_demo_13', clientId: 'cli_demo_02', staffId: 'stf_helena', serviceId: 'srv_sobrancelha', date: '2026-12-29', start: '14:00', status: 'confirmed', notes: '' },
  { id: 'apt_demo_14', clientId: 'cli_demo_01', staffId: 'stf_helena', serviceId: 'srv_sobrancelha', date: '2026-12-31', start: '16:00', status: 'booked', notes: '' },
  { id: 'apt_demo_15', clientId: 'cli_demo_06', staffId: 'stf_helena', serviceId: 'srv_sobrancelha', date: '2027-01-01', start: '09:00', status: 'confirmed', notes: '' },
]

function loadEnvFile() {
  let text = ''
  try {
    text = readFileSync(new URL('../.env', import.meta.url), 'utf8')
  } catch {
    return
  }
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eq = trimmed.indexOf('=')
    if (eq < 1) continue
    const key = trimmed.slice(0, eq).trim()
    let value = trimmed.slice(eq + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (!process.env[key]) process.env[key] = value
  }
}

function must(value: string | undefined, name: string) {
  const next = value?.trim()
  if (!next) throw new Error(`Falta ${name}`)
  return next
}

function parseMin(value: string) {
  const [hour, minute] = value.split(':').map(Number)
  return hour * 60 + minute
}

function assertAgenda() {
  const minutes = new Map(services.map((service) => [service.id, service.minutes]))
  for (const person of staff) {
    const list = appointments.filter((appt) => appt.staffId === person.id && appt.status !== 'cancelled')
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i]
        const b = list[j]
        if (a.date !== b.date) continue
        const a0 = parseMin(a.start)
        const b0 = parseMin(b.start)
        const a1 = a0 + (minutes.get(a.serviceId) ?? 60)
        const b1 = b0 + (minutes.get(b.serviceId) ?? 60)
        if (a0 < b1 && b0 < a1) throw new Error(`Agenda sobreposta: ${person.name} ${a.date} ${a.start} e ${b.start}`)
      }
    }
  }
  for (const appt of appointments) {
    const start = parseMin(appt.start)
    const end = start + (minutes.get(appt.serviceId) ?? 60)
    if (start < OPEN_MIN || end > CLOSE_MIN) throw new Error(`Fora do horário: ${appt.id} ${appt.start}`)
    const day = new Date(`${appt.date}T12:00:00`).getDay()
    if (day === 0) throw new Error(`Domingo não entra na demo: ${appt.id}`)
  }
}

async function findUser(admin: SupabaseClient, email: string) {
  let page = 1
  for (;;) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 })
    if (error) throw new Error(error.message)
    const found = data.users.find((user) => user.email?.toLowerCase() === email)
    if (found) return found
    if (data.users.length < 200) return null
    page += 1
  }
}

async function ensureUser(admin: SupabaseClient) {
  const existing = await findUser(admin, DEMO_EMAIL)
  if (!existing) {
    const created = await admin.auth.admin.createUser({
      email: DEMO_EMAIL,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { name: 'Demonstração Studio Bella' },
    })
    if (created.error || !created.data.user) throw new Error(created.error?.message ?? 'Não criei o usuário')
    return created.data.user
  }
  const updated = await admin.auth.admin.updateUserById(existing.id, {
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { ...existing.user_metadata, name: 'Demonstração Studio Bella' },
  })
  if (updated.error || !updated.data.user) throw new Error(updated.error?.message ?? 'Não atualizei o usuário')
  return updated.data.user
}

function fail(error: { message: string } | null, label: string) {
  if (error) throw new Error(`${label}: ${error.message}`)
}

async function main() {
  loadEnvFile()
  assertAgenda()
  const url = must(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL, 'VITE_SUPABASE_URL')
  const serviceKey = must(process.env.SUPABASE_SERVICE_ROLE_KEY, 'SUPABASE_SERVICE_ROLE_KEY')
  const anonKey = must(process.env.VITE_SUPABASE_ANON_KEY, 'VITE_SUPABASE_ANON_KEY')
  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const user = await ensureUser(admin)

  const illumina = await admin.from('businesses').select('id, name').eq('name', EXISTING_SALON).maybeSingle()
  fail(illumina.error, 'salão existente')

  const member = await admin.from('members').select('business_id').eq('user_id', user.id).maybeSingle()
  fail(member.error, 'membro')
  let businessId = member.data?.business_id ? String(member.data.business_id) : ''
  if (illumina.data?.id && businessId === illumina.data.id) {
    throw new Error('A conta demo está presa no salão real. Não alterei os dados dele.')
  }
  if (!businessId) {
    businessId = crypto.randomUUID()
    const createdBiz = await admin.from('businesses').insert({
      id: businessId,
      name: DEMO_NAME,
      phone: DEMO_WHATSAPP,
      city: DEMO_CITY,
      open_min: OPEN_MIN,
      close_min: CLOSE_MIN,
      demo: false,
    })
    fail(createdBiz.error, 'criar salão')
    const createdMember = await admin.from('members').insert({
      user_id: user.id,
      business_id: businessId,
      role: 'owner',
      email: DEMO_EMAIL,
      name: 'Demonstração Studio Bella',
    })
    fail(createdMember.error, 'criar membro')
    const createdSettings = await admin.from('salon_settings').insert({ business_id: businessId })
    fail(createdSettings.error, 'criar ajustes')
  }

  const profile = await admin.from('businesses').update({
    name: DEMO_NAME,
    phone: DEMO_WHATSAPP,
    city: DEMO_CITY,
    open_min: OPEN_MIN,
    close_min: CLOSE_MIN,
    demo: false,
  }).eq('id', businessId)
  fail(profile.error, 'perfil')
  const memberUpdate = await admin.from('members').update({
    role: 'owner',
    email: DEMO_EMAIL,
    name: 'Demonstração Studio Bella',
  }).eq('user_id', user.id)
  fail(memberUpdate.error, 'membro')
  const settings = await admin.from('salon_settings').upsert({ business_id: businessId })
  fail(settings.error, 'ajustes')

  for (const table of ['sales', 'appointments', 'clients', 'staff_prices', 'services', 'staff'] as const) {
    const removed = await admin.from(table).delete().eq('business_id', businessId)
    fail(removed.error, `limpar ${table}`)
  }

  const clientName = new Map(clients.map((client) => [client.id, client.name]))
  const servicePrice = new Map(services.map((service) => [service.id, service]))
  const insertedStaff = await admin.from('staff').insert(staff.map((person) => ({
    business_id: businessId,
    id: person.id,
    name: person.name,
    role: person.role,
    color: person.color,
    email: '',
    phone: '',
    bookable: true,
    work_start: '09:00',
    work_end: '19:00',
    commission_percent: 0,
  })))
  fail(insertedStaff.error, 'profissionais')
  const insertedServices = await admin.from('services').insert(services.map((service) => ({
    business_id: businessId,
    id: service.id,
    name: service.name,
    category: service.category,
    minutes: service.minutes,
    price: service.price,
    return_days: 30,
  })))
  fail(insertedServices.error, 'serviços')
  const insertedClients = await admin.from('clients').insert(clients.map((client) => ({
    business_id: businessId,
    id: client.id,
    name: client.name,
    email: '',
    phone: client.phone,
    notes: '',
    birthday: '',
    allergies: '',
    points: 0,
    credit: 0,
    created_at: '2026-12-26',
  })))
  fail(insertedClients.error, 'clientes')
  const insertedAppts = await admin.from('appointments').insert(appointments.map((appt) => ({
    business_id: businessId,
    id: appt.id,
    client_id: appt.clientId,
    client_name: clientName.get(appt.clientId) ?? '',
    staff_id: appt.staffId,
    service_id: appt.serviceId,
    date: appt.date,
    start: appt.start,
    status: appt.status,
    notes: appt.notes,
  })))
  fail(insertedAppts.error, 'agendamentos')
  const completed = appointments.filter((appt) => appt.status === 'completed')
  const insertedSales = await admin.from('sales').insert(completed.map((appt) => {
    const service = servicePrice.get(appt.serviceId)
    const price = service?.price ?? 0
    return {
      business_id: businessId,
      id: `sale_${appt.id}`,
      appointment_id: appt.id,
      client_id: appt.clientId,
      client_name: clientName.get(appt.clientId) ?? '',
      staff_id: appt.staffId,
      items: [{ name: service?.name ?? 'Serviço', qty: 1, price, kind: 'service' }],
      tip: 0,
      discount: 0,
      method: 'pix',
      total: price,
      points_used: 0,
      points_earned: 0,
      credit_used: 0,
      gift_card_id: null,
      gift_used: 0,
      commission: 0,
      refunded_at: '',
      refund_reason: '',
      created_at: `${appt.date}T${appt.start}:00`,
    }
  }))
  fail(insertedSales.error, 'vendas')

  const anon = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const login = await anon.rpc('app_login', { p_email: DEMO_EMAIL, p_password: DEMO_PASSWORD })
  if (login.error || !login.data?.token) throw new Error(`Login: ${login.error?.message ?? 'sem sessão'}`)
  const own = await anon.rpc('app_select', { p_token: login.data.token, p_table: 'businesses' })
  fail(own.error, 'leitura da demo')
  const salonRow = own.data as { name?: string; phone?: string; open_min?: number; close_min?: number } | null
  if (salonRow?.name !== DEMO_NAME || salonRow.phone !== DEMO_WHATSAPP) throw new Error('O salão demo não ficou com nome e WhatsApp esperados')
  if (salonRow.open_min !== OPEN_MIN || salonRow.close_min !== CLOSE_MIN) throw new Error('O horário do salão demo não ficou 9h às 19h')
  await anon.rpc('app_logout', { p_token: login.data.token })

  const salon = await anon.rpc('public_salon', { p_slug: DEMO_SLUG })
  const publicPage = salon.error ? `indisponível: ${salon.error.message}` : 'ok'

  const counts = {
    servicos: services.length,
    profissionais: staff.length,
    clientes: clients.length,
    agendamentos: appointments.length,
    confirmados: appointments.filter((appt) => appt.status === 'confirmed').length,
    marcados: appointments.filter((appt) => appt.status === 'booked').length,
    concluidos: appointments.filter((appt) => appt.status === 'completed').length,
    cancelados: appointments.filter((appt) => appt.status === 'cancelled').length,
    vendas: completed.length,
  }
  console.log(JSON.stringify({
    email: DEMO_EMAIL,
    slug_previsto: DEMO_SLUG,
    businessId,
    userId: user.id,
    pagina_publica: publicPage,
    ...counts,
  }, null, 2))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
