import { logoOf } from './logo'
import { mediaRows } from './mediaFiles'
import { seedState } from './seed'
import type { State } from './types'

const KEY = 'frexa.v1'

export function loadLocal(): State {
  const seed = seedState()
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return seed
    const parsed = JSON.parse(raw) as Partial<State>
    if (!parsed || !Array.isArray(parsed.staff) || !Array.isArray(parsed.appointments)) return seed
    return {
      ...seed,
      ...parsed,
      business: { ...seed.business, ...(parsed.business ?? {}), logo: logoOf(parsed.business?.logo) },
      staff: parsed.staff.map((person) => {
        const seeded = seed.staff.find((item) => item.id === person.id)
        return {
          ...person,
          commissionPercent:
            typeof person.commissionPercent === 'number'
              ? person.commissionPercent
              : parsed.demo
                ? (seeded?.commissionPercent ?? 0)
                : 0,
        }
      }),
      services: (parsed.services ?? seed.services).map((service) => ({
        ...service,
        returnDays:
          typeof service.returnDays === 'number'
            ? service.returnDays
            : (seed.services.find((item) => item.id === service.id)?.returnDays ?? 0),
      })),
      products: parsed.products ?? [],
      clients: (parsed.clients ?? []).map((client) => {
        const seeded = seed.clients.find((item) => item.id === client.id)
        return {
          ...client,
          birthday: client.birthday ?? (parsed.demo ? (seeded?.birthday ?? '') : ''),
          allergies: client.allergies ?? (parsed.demo ? (seeded?.allergies ?? '') : ''),
          points: typeof client.points === 'number' ? client.points : parsed.demo ? (seeded?.points ?? 0) : 0,
          credit: typeof client.credit === 'number' ? client.credit : parsed.demo ? (seeded?.credit ?? 0) : 0,
        }
      }),
      appointments: parsed.appointments,
      sales: (parsed.sales ?? []).map((sale) => ({
        ...sale,
        pointsUsed: sale.pointsUsed ?? 0,
        pointsEarned: sale.pointsEarned ?? 0,
        creditUsed: sale.creditUsed ?? 0,
        giftCardId: sale.giftCardId ?? null,
        giftUsed: sale.giftUsed ?? 0,
        commission: typeof sale.commission === 'number' ? sale.commission : 0,
        refundedAt: sale.refundedAt ?? '',
        refundReason: sale.refundReason ?? '',
      })),
      templates: Array.isArray(parsed.templates) ? parsed.templates : seed.templates,
      documents: Array.isArray(parsed.documents) ? parsed.documents : [],
      crm: { ...seed.crm, ...(parsed.crm ?? {}) },
      outreach: Array.isArray(parsed.outreach) ? parsed.outreach : [],
      loyalty: { ...seed.loyalty, ...(parsed.loyalty ?? {}) },
      waitlist: (Array.isArray(parsed.waitlist) ? parsed.waitlist : parsed.demo ? seed.waitlist : []).map((item) => ({
        id: item.id,
        clientId: item.clientId ?? null,
        clientName: item.clientName ?? '',
        phone: item.phone ?? '',
        serviceId: item.serviceId ?? '',
        staffId: item.staffId ?? '',
        date: item.date ?? '',
        note: item.note ?? '',
        createdAt: item.createdAt ?? '',
      })),
      staffPrices: Array.isArray(parsed.staffPrices) ? parsed.staffPrices : parsed.demo ? seed.staffPrices : [],
      giftCards: Array.isArray(parsed.giftCards) ? parsed.giftCards : parsed.demo ? seed.giftCards : [],
      members: [],
      invites: [],
      pendingInvite: null,
      media: mediaRows(parsed.media),
      session: parsed.session ?? null,
      demo: parsed.demo ?? false,
      version: 1,
    }
  } catch {
    return seed
  }
}

export function localSalonRaw() {
  return localStorage.getItem(KEY)
}
