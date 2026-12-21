import type { PayMethod, Status } from './types'

export function pad(n: number) {
  return String(n).padStart(2, '0')
}

export function ymd(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function addDays(date: string, days: number) {
  const [y, m, dd] = date.split('-').map(Number)
  const dt = new Date(y, m - 1, dd)
  dt.setDate(dt.getDate() + days)
  return ymd(dt)
}

export function parseMin(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

export function fmtMin(mins: number) {
  const safe = ((mins % (24 * 60)) + 24 * 60) % (24 * 60)
  return `${pad(Math.floor(safe / 60))}:${pad(safe % 60)}`
}

export function todayStr() {
  return ymd(new Date())
}

export function nowStamp() {
  const d = new Date()
  return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function money(n: number) {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

export function dayLabel(date: string) {
  const today = todayStr()
  const [y, m, d] = date.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  const pretty = dt.toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
  if (date === today) return `Hoje, ${pretty}`
  if (date === addDays(today, 1)) return `Amanhã, ${pretty}`
  if (date === addDays(today, -1)) return `Ontem, ${pretty}`
  const w = dt.toLocaleDateString('pt-BR', { weekday: 'long' })
  return `${w}, ${pretty}`
}

export function weekdayShort(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
}

export function dayNumber(date: string) {
  return Number(date.slice(8, 10))
}

export function formatWhen(stamp: string) {
  const [date, time] = stamp.split('T')
  const [y, m, d] = date.split('-').map(Number)
  const [hh, mm] = (time ?? '00:00').split(':')
  const dt = new Date(y, m - 1, d, Number(hh), Number(mm))
  return dt.toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name
}

export function digits(phone: string) {
  return phone.replace(/\D/g, '')
}

export function nameFromEmail(email: string) {
  const local = email.split('@')[0] || 'Você'
  return local
    .replace(/[._-]+/g, ' ')
    .replace(/\b\p{L}/gu, (c) => c.toUpperCase())
}

export function mailLink(email: string, subject: string, body: string) {
  const to = email.trim()
  if (!to) return ''
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

export function accessRoleLabel(role: string) {
  if (role === 'owner') return 'Dono'
  if (role === 'partner') return 'Sócio'
  return 'Empregado'
}

export function waLink(phone: string, text: string) {
  let d = digits(phone)
  if (!d) return ''
  if (d.startsWith('0')) d = d.replace(/^0+/, '')
  if (!d.startsWith('55')) d = `55${d}`
  return `https://wa.me/${d}?text=${encodeURIComponent(text)}`
}

export const STATUS_LABEL: Record<Status, string> = {
  booked: 'Marcado',
  confirmed: 'Confirmado',
  arrived: 'Chegou',
  in_service: 'Em atendimento',
  completed: 'Concluído',
  no_show: 'Faltou',
  cancelled: 'Cancelado',
}

export const STATUS_ORDER: Status[] = [
  'booked',
  'confirmed',
  'arrived',
  'in_service',
  'completed',
  'no_show',
  'cancelled',
]

export const PAY_LABEL: Record<PayMethod, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  credito: 'Crédito',
  debito: 'Débito',
}

export const PAY_ORDER: PayMethod[] = ['pix', 'credito', 'debito', 'dinheiro']

export const BRAND_COLOR = '#ff5a1f'

export const PALETTE = [BRAND_COLOR, '#0f766e', '#db2777', '#c2410c', '#0369a1', '#7c3aed', '#3f6212', '#be123c']
