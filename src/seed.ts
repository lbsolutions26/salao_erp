import { defaultCrm, defaultLoyalty } from './crm'
import { addDays, BRAND_COLOR, parseMin, todayStr, ymd } from './format'
import { commissionFor } from './money'
import { defaultTemplates } from './templates'
import type { Appointment, Business, Client, PayMethod, Product, Sale, Service, Session, Staff, State, Status, WaitEntry } from './types'

function localBusiness(patch: Partial<Business> = {}): Business {
  return {
    name: 'Meu salão',
    phone: '',
    city: '',
    openMin: 8 * 60,
    closeMin: 20 * 60,
    logo: '',
    slug: '',
    contactWhatsapp: '',
    status: 'local',
    trialStartedAt: null,
    trialEndsAt: null,
    paidUntil: null,
    ...patch,
  }
}

export const SERVICES: Service[] = [
  { id: 'srv_corte_f', name: 'Corte feminino', category: 'Cabelo', minutes: 60, price: 140, returnDays: 35 },
  { id: 'srv_corte_m', name: 'Corte masculino', category: 'Cabelo', minutes: 45, price: 80, returnDays: 30 },
  { id: 'srv_cor', name: 'Coloração', category: 'Cabelo', minutes: 120, price: 320, returnDays: 45 },
  { id: 'srv_escova', name: 'Escova', category: 'Cabelo', minutes: 45, price: 95, returnDays: 0 },
  { id: 'srv_barba', name: 'Barba', category: 'Barba', minutes: 30, price: 55, returnDays: 21 },
  { id: 'srv_mani', name: 'Manicure', category: 'Unhas', minutes: 45, price: 60, returnDays: 15 },
  { id: 'srv_pedi', name: 'Pedicure', category: 'Unhas', minutes: 60, price: 80, returnDays: 21 },
  { id: 'srv_limpeza', name: 'Limpeza de pele', category: 'Estética', minutes: 75, price: 190, returnDays: 28 },
  { id: 'srv_sob', name: 'Design de sobrancelha', category: 'Estética', minutes: 30, price: 50, returnDays: 21 },
]

const PRODUCTS: Product[] = [
  { id: 'prd_sh', name: 'Shampoo 250 ml', price: 72, stock: 14 },
  { id: 'prd_mask', name: 'Máscara hidratante', price: 96, stock: 8 },
  { id: 'prd_oil', name: 'Óleo capilar', price: 58, stock: 11 },
  { id: 'prd_esm', name: 'Esmalte', price: 24, stock: 30 },
]

const STAFF: Staff[] = [
  { id: 'stf_ana', name: 'Ana Ribeiro', role: 'Colorista', color: BRAND_COLOR, email: 'ana@lumestudio.com.br', phone: '(11) 98810-1001', bookable: true, workStart: '09:00', workEnd: '18:00', commissionPercent: 40 },
  { id: 'stf_bruno', name: 'Bruno Alves', role: 'Barbeiro', color: '#0f766e', email: 'bruno@lumestudio.com.br', phone: '(11) 98810-1002', bookable: true, workStart: '09:00', workEnd: '19:00', commissionPercent: 35 },
  { id: 'stf_clara', name: 'Clara Mendes', role: 'Nail designer', color: '#db2777', email: 'clara@lumestudio.com.br', phone: '(11) 98810-1003', bookable: true, workStart: '10:00', workEnd: '19:00', commissionPercent: 30 },
  { id: 'stf_diego', name: 'Diego Santos', role: 'Esteticista', color: '#c2410c', email: 'diego@lumestudio.com.br', phone: '(11) 98810-1004', bookable: true, workStart: '11:00', workEnd: '20:00', commissionPercent: 25 },
]

function clientList(today: string): Client[] {
  const rows: [string, string, string, string, string][] = [
    ['cli_marina', 'Marina Costa', 'marina.costa@email.com', '(11) 98801-2201', 'Prefere corte na altura do ombro. Alérgica a amônia.'],
    ['cli_helena', 'Helena Duarte', 'helena.duarte@email.com', '(11) 98711-4410', 'Toma café sem açúcar enquanto espera.'],
    ['cli_camila', 'Camila Rocha', 'camila.rocha@email.com', '(11) 99620-1188', ''],
    ['cli_patricia', 'Patrícia Nunes', 'patricia.nunes@email.com', '(11) 98120-3344', 'Unhas sempre em tons neutros.'],
    ['cli_juliana', 'Juliana Pires', 'juliana.pires@email.com', '(11) 99210-7781', ''],
    ['cli_fernanda', 'Fernanda Lima', 'fernanda.lima@email.com', '(11) 98550-6620', 'Pele sensível. Evitar ácidos fortes.'],
    ['cli_ricardo', 'Ricardo Teixeira', 'ricardo.teixeira@email.com', '(11) 99701-2290', ''],
    ['cli_beatriz', 'Beatriz Almeida', 'beatriz.almeida@email.com', '(11) 98877-1042', ''],
    ['cli_sofia', 'Sofia Martins', 'sofia.martins@email.com', '(11) 99140-8803', ''],
    ['cli_gustavo', 'Gustavo Henrique', 'gustavo.h@email.com', '(11) 98440-2219', ''],
    ['cli_lara', 'Lara Vicente', 'lara.vicente@email.com', '(11) 99661-4502', ''],
    ['cli_renata', 'Renata Campos', 'renata.campos@email.com', '(11) 98770-6615', ''],
    ['cli_paula', 'Paula Nogueira', 'paula.nogueira@email.com', '(11) 98820-4411', ''],
  ]
  const birthdays: Record<string, string> = {
    cli_marina: today.slice(5),
    cli_helena: addDays(today, 2).slice(5),
  }
  return rows.map((row, index) => ({
    id: row[0],
    name: row[1],
    email: row[2],
    phone: row[3],
    notes: row[4],
    birthday: birthdays[row[0]] ? `1990-${birthdays[row[0]]}` : '',
    allergies: row[0] === 'cli_marina' ? 'Amônia' : row[0] === 'cli_fernanda' ? 'Ácidos fortes' : '',
    points: row[0] === 'cli_marina' ? 40 : 0,
    credit: row[0] === 'cli_marina' ? 25 : 0,
    createdAt: addDays(today, -140 + index * 3),
  }))
}

function statusFor(date: string, start: string, minutes: number, today: string, forced?: Status): Status {
  if (forced) return forced
  if (date < today) return 'completed'
  if (date > today) return 'booked'
  const nowMin = new Date().getHours() * 60 + new Date().getMinutes()
  const startMin = parseMin(start)
  if (nowMin >= startMin + minutes) return 'completed'
  if (nowMin >= startMin) return 'in_service'
  if (nowMin >= startMin - 45) return 'confirmed'
  return 'booked'
}

function makeAppointment(
  id: string,
  client: Client,
  staffId: string,
  serviceId: string,
  date: string,
  start: string,
  today: string,
  notes = '',
  forced?: Status,
): Appointment {
  const service = SERVICES.find((item) => item.id === serviceId)!
  return {
    id,
    clientId: client.id,
    clientName: client.name,
    staffId,
    serviceId,
    date,
    start,
    notes,
    status: statusFor(date, start, service.minutes, today, forced),
  }
}

const PAY: PayMethod[] = ['pix', 'credito', 'debito', 'dinheiro']

function saleFrom(appt: Appointment, index: number, withProduct: boolean): Sale {
  const service = SERVICES.find((item) => item.id === appt.serviceId)!
  const items: Sale['items'] = [{ name: service.name, qty: 1, price: service.price, kind: 'service' }]
  if (withProduct) items.push({ name: 'Shampoo 250 ml', qty: 1, price: 72, kind: 'product', productId: 'prd_sh' })
  const tip = index % 3 === 0 ? Math.round(service.price * 0.1) : 0
  const sub = items.reduce((sum, item) => sum + item.price * item.qty, 0)
  return {
    id: `sale_${appt.id}`,
    appointmentId: appt.id,
    clientId: appt.clientId,
    clientName: appt.clientName,
    staffId: appt.staffId,
    items,
    tip,
    discount: 0,
    method: PAY[index % PAY.length],
    total: sub + tip,
    pointsUsed: 0,
    pointsEarned: 0,
    creditUsed: 0,
    giftCardId: null,
    giftUsed: 0,
    commission: commissionFor(STAFF.find((person) => person.id === appt.staffId), items, 0),
    refundedAt: '',
    refundReason: '',
    createdAt: `${appt.date}T${appt.start}:00`,
  }
}

function waitBeatriz(today: string, client: Client): WaitEntry {
  return {
    id: 'wait_beatriz',
    clientId: client.id,
    clientName: client.name,
    phone: client.phone,
    serviceId: 'srv_sob',
    staffId: 'stf_diego',
    date: addDays(today, 1),
    note: 'Prefere de manhã.',
    createdAt: `${today}T08:00:00`,
  }
}

export function seedState(): State {
  const today = todayStr()
  const clients = clientList(today)
  const byId = (id: string) => clients.find((client) => client.id === id)!
  const appointments: Appointment[] = []

  const history = [
    { staffId: 'stf_ana', serviceId: 'srv_corte_f', clientId: 'cli_marina', start: '09:00' },
    { staffId: 'stf_ana', serviceId: 'srv_escova', clientId: 'cli_helena', start: '11:00' },
    { staffId: 'stf_bruno', serviceId: 'srv_corte_m', clientId: 'cli_ricardo', start: '10:00' },
    { staffId: 'stf_clara', serviceId: 'srv_mani', clientId: 'cli_patricia', start: '14:00' },
    { staffId: 'stf_diego', serviceId: 'srv_limpeza', clientId: 'cli_fernanda', start: '15:00' },
  ]
  for (let offset = -6; offset <= -1; offset += 1) {
    const date = addDays(today, offset)
    history.forEach((row, index) => {
      const forced: Status | undefined = offset === -1 && index === 3 ? 'no_show' : 'completed'
      appointments.push(
        makeAppointment(
          `apt_h_${offset}_${index}`,
          byId(row.clientId),
          row.staffId,
          row.serviceId,
          date,
          row.start,
          today,
          '',
          forced,
        ),
      )
    })
  }

  const todayRows: [string, string, string, string, string, string][] = [
    ['apt_t_1', 'cli_marina', 'stf_ana', 'srv_corte_f', '09:00', ''],
    ['apt_t_2', 'cli_helena', 'stf_ana', 'srv_cor', '10:30', 'Retoque de raiz, tom 6.1.'],
    ['apt_t_3', 'cli_camila', 'stf_ana', 'srv_escova', '14:00', ''],
    ['apt_t_4', 'cli_juliana', 'stf_ana', 'srv_corte_f', '16:00', ''],
    ['apt_t_5', 'cli_ricardo', 'stf_bruno', 'srv_corte_m', '09:30', ''],
    ['apt_t_6', 'cli_gustavo', 'stf_bruno', 'srv_barba', '11:00', ''],
    ['apt_t_7', 'cli_sofia', 'stf_bruno', 'srv_corte_m', '15:00', ''],
    ['apt_t_8', 'cli_patricia', 'stf_clara', 'srv_mani', '10:00', ''],
    ['apt_t_9', 'cli_lara', 'stf_clara', 'srv_pedi', '13:30', ''],
    ['apt_t_10', 'cli_renata', 'stf_clara', 'srv_mani', '16:00', ''],
    ['apt_t_11', 'cli_fernanda', 'stf_diego', 'srv_limpeza', '11:00', ''],
    ['apt_t_12', 'cli_beatriz', 'stf_diego', 'srv_sob', '15:00', ''],
  ]
  for (const row of todayRows) {
    appointments.push(makeAppointment(row[0], byId(row[1]), row[2], row[3], today, row[4], today, row[5]))
  }

  appointments.push(
    makeAppointment('apt_f_1', byId('cli_marina'), 'stf_ana', 'srv_corte_f', addDays(today, 1), '10:00', today, '', 'confirmed'),
    makeAppointment('apt_f_2', byId('cli_gustavo'), 'stf_bruno', 'srv_corte_m', addDays(today, 1), '11:00', today),
    makeAppointment('apt_f_3', byId('cli_patricia'), 'stf_clara', 'srv_mani', addDays(today, 1), '15:00', today),
    makeAppointment('apt_f_4', byId('cli_juliana'), 'stf_diego', 'srv_limpeza', addDays(today, 1), '13:00', today),
    makeAppointment('apt_f_5', byId('cli_helena'), 'stf_ana', 'srv_escova', addDays(today, 2), '09:30', today),
    makeAppointment('apt_f_6', byId('cli_ricardo'), 'stf_bruno', 'srv_barba', addDays(today, 2), '16:00', today),
    makeAppointment('apt_old_cor', byId('cli_camila'), 'stf_ana', 'srv_cor', addDays(today, -45), '10:00', today, 'Coloração anterior'),
    makeAppointment('apt_old_paula', byId('cli_paula'), 'stf_bruno', 'srv_corte_m', addDays(today, -75), '16:00', today),
  )

  const sales = appointments
    .filter((appt) => appt.status === 'completed')
    .map((appt, index) => saleFrom(appt, index, appt.id === 'apt_h_-2_0'))

  return {
    version: 1,
    demo: true,
    session: null,
    business: localBusiness({ name: 'Lume Studio', phone: '(11) 3120-4400', city: 'Pinheiros, São Paulo' }),
    staff: STAFF.map((person) => ({ ...person })),
    services: SERVICES.map((service) => ({ ...service })),
    products: PRODUCTS.map((product) => ({ ...product })),
    clients,
    appointments,
    sales,
    templates: defaultTemplates(),
    documents: [],
    crm: defaultCrm(),
    outreach: [],
    loyalty: defaultLoyalty(),
    waitlist: [waitBeatriz(today, byId('cli_beatriz'))],
    staffPrices: [{ staffId: 'stf_diego', serviceId: 'srv_limpeza', price: 220 }],
    giftCards: [{ id: 'gift_lume', code: 'LUME30', initial: 30, balance: 30, clientId: null, createdAt: `${today}T08:00:00` }],
    members: [],
    invites: [],
    pendingInvite: null,
    media: [],
  }
}

export function blankState(session: Session): State {
  return {
    version: 1,
    demo: false,
    session,
    business: localBusiness(),
    staff: [
      {
        id: crypto.randomUUID(),
        name: session.name,
        role: 'Profissional',
        color: BRAND_COLOR,
        email: session.email,
        phone: '',
        bookable: true,
        workStart: '09:00',
        workEnd: '18:00',
        commissionPercent: 0,
      },
    ],
    services: SERVICES.map((service) => ({ ...service })),
    products: [],
    clients: [],
    appointments: [],
    sales: [],
    templates: defaultTemplates(),
    documents: [],
    crm: defaultCrm(),
    outreach: [],
    loyalty: defaultLoyalty(),
    waitlist: [],
    staffPrices: [],
    giftCards: [],
    members: [],
    invites: [],
    pendingInvite: null,
    media: [],
  }
}

export function guestState(): State {
  const blank = blankState({ email: '', name: '' })
  return {
    ...blank,
    session: null,
    business: { ...blank.business, name: 'Seu salão', status: 'local' },
    staff: [],
    services: [],
    products: [],
    clients: [],
    appointments: [],
    sales: [],
    templates: [],
  }
}

export function freshId() {
  return crypto.randomUUID()
}

export function stampDate(d = new Date()) {
  return ymd(d)
}
