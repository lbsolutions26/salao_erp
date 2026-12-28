import type { Business } from './types'

export const READ_ONLY_MESSAGE = 'Seu teste terminou. Dá para consultar, mas não para alterar.'

export const FOUNDER_PRICE_CENTS = 4900

export const FIRST_BATCH = [
  'Estúdio ILLUMINA',
  'Studio Bella Cris',
  'Autêntica Fashion & Beauty',
  'Bruna Oliveira | Estética Facial',
  'Dra. Tassiane Durgante',
] as const

export const MONTHLY_PLANS = [
  { label: 'Fundador R$ 49', cents: FOUNDER_PRICE_CENTS, founder: true },
  { label: 'Mensal R$ 59', cents: 5900, founder: false },
  { label: 'Mensal R$ 99', cents: 9900, founder: false },
  { label: 'Mensal R$ 149', cents: 14900, founder: false },
] as const

function foldName(value: string) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()
}

export function isFirstBatchSalon(name: string) {
  const folded = foldName(name)
  if (!folded) return false
  return FIRST_BATCH.some((salon) => foldName(salon) === folded)
}

export function planForSalon(names: string[]) {
  if (names.some((name) => isFirstBatchSalon(name))) return MONTHLY_PLANS[0]
  return MONTHLY_PLANS[1]
}

export function planFromLabel(label: string) {
  return MONTHLY_PLANS.find((plan) => plan.label === label) ?? MONTHLY_PLANS[1]
}

export function formatCents(cents: number | null | undefined) {
  if (cents == null || !Number.isFinite(cents)) return '—'
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(Math.trunc(cents))
  const whole = Math.trunc(abs / 100).toLocaleString('pt-BR')
  const frac = String(abs % 100).padStart(2, '0')
  return `${sign}R$ ${whole},${frac}`
}

export type SalonAccess = {
  status: Business['status']
  canWrite: boolean
  daysLeft: number | null
}

export function slugify(name: string) {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
}

export function slugOk(slug: string) {
  return slug.length >= 3 && slug.length <= 48 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
}

export const DEMO_SALON_SLUG = 'studio-demo-evolua'

export const PILOT_MONITOR_EMAIL = 'evolualab.gestao@gmail.com'

export function isPilotMonitor(email: string | null | undefined) {
  return (email ?? '').trim().toLowerCase() === PILOT_MONITOR_EMAIL
}

export function showsSupabaseDevSections(email: string | null | undefined, slug: string | null | undefined) {
  return isPilotMonitor(email) || (slug ?? '').trim().toLowerCase() === DEMO_SALON_SLUG
}

export function trialDaysLeft(endsAt: string, now = new Date()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const today = fmt.format(now)
  const end = fmt.format(new Date(endsAt))
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000)
}

export function trialBannerText(days: number) {
  if (days <= 0) return 'Teste grátis: termina hoje'
  if (days === 1) return 'Teste grátis: falta 1 dia'
  return `Teste grátis: faltam ${days} dias`
}

export function accessOf(business: Pick<Business, 'status' | 'trialEndsAt' | 'paidUntil'>, usingSupabase: boolean, now = Date.now()): SalonAccess {
  if (!usingSupabase || !business.status || business.status === 'local') {
    return { status: 'local', canWrite: true, daysLeft: null }
  }
  if (business.status === 'cancelled') return { status: 'cancelled', canWrite: false, daysLeft: null }
  if (business.status === 'trial') {
    const ends = business.trialEndsAt ? Date.parse(business.trialEndsAt) : Number.NaN
    const open = Number.isFinite(ends) && now < ends
    return {
      status: open ? 'trial' : 'expired',
      canWrite: open,
      daysLeft: open && business.trialEndsAt ? trialDaysLeft(business.trialEndsAt, new Date(now)) : 0,
    }
  }
  if (business.status === 'active') {
    const paid = business.paidUntil ? Date.parse(business.paidUntil) : Number.NaN
    const open = !business.paidUntil || (Number.isFinite(paid) && now < paid)
    return { status: open ? 'active' : 'expired', canWrite: open, daysLeft: null }
  }
  if (business.status === 'expired') return { status: 'expired', canWrite: false, daysLeft: 0 }
  return { status: 'active', canWrite: true, daysLeft: null }
}

export function bookingSlug(hash: string) {
  const raw = (hash.startsWith('#') ? hash.slice(1) : hash).split('?')[0]
  if (raw === 'agendar') return ''
  if (!raw.startsWith('agendar/')) return null
  try {
    return decodeURIComponent(raw.slice('agendar/'.length).split('/')[0] || '').trim().toLowerCase()
  } catch {
    return ''
  }
}

export function needsOwnerSetup(input: {
  usingSupabase: boolean
  email: string
  members: { email: string; role: string }[]
  business: Pick<Business, 'status' | 'slug' | 'name'>
}) {
  if (!input.usingSupabase) return false
  const mail = input.email.trim().toLowerCase()
  const me = input.members.find((person) => person.email.toLowerCase() === mail)
  if (!me || me.role !== 'owner') return false
  if (input.business.status !== 'trial') return false
  const name = input.business.name.trim()
  return input.business.slug.trim() === '' || name === '' || name === 'Meu salão'
}
