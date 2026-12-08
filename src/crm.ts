import { addDays, firstName, parseMin } from './format'
import type { Appointment, Client, CrmSettings, Loyalty, Outreach, Service } from './types'

export function defaultCrm(): CrmSettings {
  return {
    birthdayEnabled: true,
    birthdayLeadDays: 7,
    birthdayMessage:
      'Oi {{cliente}}, aqui é o {{empresa}}. Seu aniversário está chegando. Quer um horário de presente?',
    followMessage:
      'Oi {{cliente}}, aqui é o {{empresa}}. Já faz um tempo do seu {{servico}}, feito em {{data}}. Quer marcar de novo para manter o resultado?',
    lapsedEnabled: true,
    lapsedDays: 60,
    lapsedMessage:
      'Oi {{cliente}}, sentimos sua falta no {{empresa}}. Faz um tempo desde a última visita. Quer que eu veja um horário?',
    reminderEnabled: true,
    reminderMessage:
      'Oi {{cliente}}, aqui é o {{empresa}}. Lembrete: {{servico}} {{data}} às {{hora}}. Pode confirmar?',
  }
}

export function defaultLoyalty(): Loyalty {
  return { enabled: true, spendPerPoint: 10, pointsPerReal: 10 }
}

export type NoticeKind = 'birthday' | 'follow' | 'lapsed' | 'reminder'

export type Notice = {
  kind: NoticeKind
  order: number
  ref: string
  clientId: string
  clientName: string
  phone: string
  email: string
  title: string
  detail: string
  message: string
}

function fill(template: string, vars: Record<string, string>) {
  return template.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_match, key: string) => vars[key.toLowerCase()] ?? '')
}

function monthDay(value: string) {
  if (/^\d{2}-\d{2}$/.test(value)) return value
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.slice(5)
  return ''
}

function daysUntil(mmdd: string, today: string) {
  const year = Number(today.slice(0, 4))
  const candidate = (y: number) => {
    const iso = `${y}-${mmdd}`
    const [yy, m, d] = iso.split('-').map(Number)
    const dt = new Date(yy, m - 1, d)
    if (dt.getFullYear() !== yy || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null
    return iso
  }
  let next = candidate(year)
  if (!next) return null
  if (next < today) next = candidate(year + 1)
  if (!next) return null
  const [y, m, d] = next.split('-').map(Number)
  const [ty, tm, td] = today.split('-').map(Number)
  const diff = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000)
  return { days: diff, year: next.slice(0, 4) }
}

function brDate(iso: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('/') : iso
}

function vars(client: Client, company: string, service: string, date: string, hora = '') {
  return { cliente: firstName(client.name), empresa: company, servico: service, data: date, hora }
}

export function dueNotices(input: {
  today: string
  company: string
  clients: Client[]
  services: Service[]
  appointments: Appointment[]
  crm: CrmSettings
  outreach: Outreach[]
  nowMin?: number
}): Notice[] {
  const { today, company, clients, services, appointments, crm, outreach } = input
  const seen = new Set(outreach.map((item) => item.ref))
  const notices: Notice[] = []
  const nowMin = input.nowMin ?? new Date().getHours() * 60 + new Date().getMinutes()
  const tomorrow = addDays(today, 1)

  if (crm.reminderEnabled) {
    for (const appt of appointments) {
      if ((appt.status !== 'booked' && appt.status !== 'confirmed') || !appt.clientId) continue
      if (appt.date !== today && appt.date !== tomorrow) continue
      if (appt.date === today && parseMin(appt.start) <= nowMin) continue
      const ref = `remind:${appt.id}`
      if (seen.has(ref)) continue
      const client = clients.find((item) => item.id === appt.clientId)
      if (!client) continue
      const service = services.find((item) => item.id === appt.serviceId)
      const whenLabel = appt.date === today ? 'Hoje' : 'Amanhã'
      notices.push({
        kind: 'reminder',
        order: appt.date === today ? 0 : 1,
        ref,
        clientId: client.id,
        clientName: client.name,
        phone: client.phone,
        email: client.email,
        title: 'Lembrete de horário',
        detail: `${whenLabel} às ${appt.start} · ${service?.name ?? 'Atendimento'}`,
        message: fill(
          crm.reminderMessage,
          vars(client, company, service?.name ?? 'atendimento', whenLabel.toLowerCase(), appt.start),
        ),
      })
    }
  }

  if (crm.birthdayEnabled) {
    const lead = Math.max(0, crm.birthdayLeadDays)
    for (const client of clients) {
      const when = daysUntil(monthDay(client.birthday), today)
      if (!when || when.days > lead) continue
      const ref = `birthday:${client.id}:${when.year}`
      if (seen.has(ref)) continue
      const detail = when.days === 0 ? 'Hoje' : when.days === 1 ? 'Amanhã' : `Em ${when.days} dias`
      notices.push({
        kind: 'birthday',
        order: 20 + when.days,
        ref,
        clientId: client.id,
        clientName: client.name,
        phone: client.phone,
        email: client.email,
        title: 'Aniversário',
        detail,
        message: fill(crm.birthdayMessage, vars(client, company, 'atendimento', '')),
      })
    }
  }

  for (const appt of appointments) {
    if (appt.status !== 'completed' || !appt.clientId) continue
    const service = services.find((item) => item.id === appt.serviceId)
    if (!service?.returnDays) continue
    const due = addDays(appt.date, service.returnDays)
    if (due > today || addDays(due, 21) < today) continue
    const cameBack = appointments.some(
      (other) =>
        other.id !== appt.id &&
        other.clientId === appt.clientId &&
        other.serviceId === appt.serviceId &&
        other.status !== 'cancelled' &&
        other.status !== 'no_show' &&
        (other.date > appt.date || (other.date === appt.date && other.start > appt.start)),
    )
    if (cameBack) continue
    const ref = `follow:${appt.id}`
    if (seen.has(ref)) continue
    const client = clients.find((item) => item.id === appt.clientId)
    if (!client) continue
    notices.push({
      kind: 'follow',
      order: 100,
      ref,
      clientId: client.id,
      clientName: client.name,
      phone: client.phone,
      email: client.email,
      title: 'Hora de voltar',
      detail: `${service.name} em ${brDate(appt.date)} · ${service.returnDays} dias`,
      message: fill(crm.followMessage, vars(client, company, service.name, brDate(appt.date))),
    })
  }

  if (crm.lapsedEnabled) {
    const last = new Map<string, string>()
    for (const appt of appointments) {
      if (appt.status !== 'completed' || !appt.clientId) continue
      const prev = last.get(appt.clientId)
      if (!prev || appt.date > prev) last.set(appt.clientId, appt.date)
    }
    const quiet = Math.max(1, crm.lapsedDays)
    for (const [clientId, visit] of last) {
      const due = addDays(visit, quiet)
      if (due > today || addDays(due, 30) < today) continue
      const booked = appointments.some(
        (appt) => appt.clientId === clientId && appt.date >= today && appt.status !== 'cancelled',
      )
      if (booked) continue
      const ref = `lapsed:${clientId}:${visit}`
      if (seen.has(ref)) continue
      const client = clients.find((item) => item.id === clientId)
      if (!client) continue
      notices.push({
        kind: 'lapsed',
        order: 200,
        ref,
        clientId: client.id,
        clientName: client.name,
        phone: client.phone,
        email: client.email,
        title: 'Sumiu',
        detail: `Última visita em ${brDate(visit)}`,
        message: fill(crm.lapsedMessage, vars(client, company, 'atendimento', brDate(visit))),
      })
    }
  }

  return notices.sort((a, b) => a.order - b.order || a.clientName.localeCompare(b.clientName, 'pt-BR'))
}
