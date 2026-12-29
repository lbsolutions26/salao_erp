import { dayLabel, firstName, ymd } from './format'
import { DEMO_SALON_SLUG } from './trial'

// O navegador fala só com o servidor local. A chave da Evolution não entra aqui.
export const WHATSAPP_SERVER = 'http://127.0.0.1:8791'
export const WHATSAPP_UNAVAILABLE = 'O WhatsApp deste salão ainda não está disponível neste computador.'

const UPCOMING = new Set(['booked', 'confirmed'])

export type WhatsappTemplate = {
  id: string
  name: string
  body: string
}

export type WhatsappMessage = {
  id: string
  direction: string
  body: string
  status: string
  createdAt: string
}

export type WhatsappFields = {
  nome: string
  data: string
  hora: string
  servico: string
}

type Visit = {
  clientId: string | null
  date: string
  start: string
  status: string
  serviceId: string
}

type ServiceName = {
  id: string
  name: string
}

export function isDemoSalon(slug: string | null | undefined) {
  return (slug ?? '').trim().toLowerCase() === DEMO_SALON_SLUG
}

export function whatsappCanManage(
  usingSupabase: boolean,
  email: string | null | undefined,
  members: { email: string; role: string }[],
) {
  if (!usingSupabase) return true
  const mail = (email ?? '').trim().toLowerCase()
  const me = members.find((person) => person.email.toLowerCase() === mail)
  return me?.role === 'owner' || me?.role === 'partner'
}

export function fillWhatsappTemplate(body: string, fields: WhatsappFields) {
  return body
    .replaceAll('{nome}', fields.nome)
    .replaceAll('{data}', fields.data)
    .replaceAll('{hora}', fields.hora)
    .replaceAll('{servico}', fields.servico)
}

export function nextVisitFields(
  clientName: string,
  clientId: string,
  appointments: Visit[],
  services: ServiceName[],
  now = new Date(),
): WhatsappFields {
  const today = ymd(now)
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const next = appointments
    .filter((item) => {
      if (item.clientId !== clientId || !UPCOMING.has(item.status)) return false
      if (item.date > today) return true
      if (item.date < today) return false
      const [hour, minute] = item.start.split(':').map(Number)
      return hour * 60 + minute >= nowMin
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))[0]
  const service = next ? services.find((item) => item.id === next.serviceId) : undefined
  return {
    nome: firstName(clientName),
    data: next ? dayLabel(next.date) : '',
    hora: next?.start ?? '',
    servico: service?.name ?? '',
  }
}

export function whatsappStateLabel(state: string) {
  if (state === 'connected') return 'Conectado'
  if (state === 'connecting') return 'Aguardando a leitura do QR'
  return 'Desconectado'
}

export function whatsappStatusLabel(status: string) {
  if (status === 'enviada') return 'Enviada'
  if (status === 'recebida') return 'Recebida'
  if (status === 'erro') return 'Não enviada'
  return status
}
