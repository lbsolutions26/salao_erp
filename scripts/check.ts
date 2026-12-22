import { addDays, parseMin, ymd } from '../src/format.ts'
import { clampPan, logoBox, logoClearsRadius, logoFitZoom, LOGO_SLOT_RADIUS } from '../src/logo.ts'
import { availableSlots, clashes, layoutLanes, overlaps } from '../src/logic.ts'
import { commissionFor, priceFor } from '../src/money.ts'
import { seedState } from '../src/seed.ts'

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg)
}

assert(overlaps(0, 60, 60, 120) === false, 'back-to-back is free')
assert(overlaps(0, 60, 30, 90) === true, 'partial overlap')
assert(addDays('2026-12-31', 1) === '2027-01-01', 'month rollover')
assert(ymd(new Date(2026, 11, 7)) === '2026-12-07', 'ymd local')
assert(parseMin('09:30') === 570, 'parse minutes')

const alone = layoutLanes([{ id: 'a', start: 0, end: 60 }])
assert(alone[0].lane === 0 && alone[0].lanes === 1, 'single lane')

const pair = layoutLanes([
  { id: 'a', start: 0, end: 60 },
  { id: 'b', start: 30, end: 90 },
])
const pairA = pair.find((item) => item.id === 'a')
const pairB = pair.find((item) => item.id === 'b')
assert(pairA?.lane === 0 && pairB?.lane === 1 && pairA.lanes === 2 && pairB.lanes === 2, 'two overlapping lanes')

const touch = layoutLanes([
  { id: 'a', start: 0, end: 60 },
  { id: 'b', start: 60, end: 120 },
])
assert(touch.every((item) => item.lane === 0 && item.lanes === 1), 'touching stays one lane')

const slots = availableSlots({
  openMin: 480,
  closeMin: 720,
  workStart: 480,
  workEnd: 720,
  duration: 60,
  busy: [{ start: 540, end: 600 }],
})
assert(slots.includes(480), '08:00 is free before a 09:00 block')
assert(!slots.includes(495), '08:15 hits the 09:00 block')
assert(slots.includes(600), '10:00 starts as the block ends')
assert(!slots.includes(675), '11:15 does not fit before close')

const hit = clashes(
  [{ id: 'a', staffId: 's', date: '2026-12-07', start: 540, end: 600, status: 'booked' }],
  { staffId: 's', date: '2026-12-07', start: 570, end: 630 },
)
assert(hit, 'clash detected')
const free = clashes(
  [{ id: 'a', staffId: 's', date: '2026-12-07', start: 540, end: 600, status: 'cancelled' }],
  { staffId: 's', date: '2026-12-07', start: 540, end: 600 },
)
assert(!free, 'cancelled does not block')

const demo = seedState()
const minutes = new Map(demo.services.map((service) => [service.id, service.minutes]))
for (const person of demo.staff) {
  const list = demo.appointments.filter((appt) => appt.staffId === person.id && appt.status !== 'cancelled')
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const a = list[i]
      const b = list[j]
      if (a.date !== b.date) continue
      const a0 = parseMin(a.start)
      const b0 = parseMin(b.start)
      const clash = overlaps(a0, a0 + (minutes.get(a.serviceId) ?? 60), b0, b0 + (minutes.get(b.serviceId) ?? 60))
      assert(!clash, `agenda sobreposta: ${person.name} ${a.date} ${a.start} e ${b.start}`)
    }
  }
}
const completed = demo.appointments.filter((appt) => appt.status === 'completed')
assert(completed.every((appt) => demo.sales.some((sale) => sale.appointmentId === appt.id)), 'concluído sem venda')
assert(new Set(demo.sales.map((sale) => sale.id)).size === demo.sales.length, 'venda duplicada')

const limpeza = demo.services.find((service) => service.id === 'srv_limpeza')
assert(limpeza !== undefined && priceFor(limpeza, 'stf_diego', demo.staffPrices) === 220, 'preço do Diego')
assert(limpeza !== undefined && priceFor(limpeza, 'stf_ana', demo.staffPrices) === limpeza.price, 'preço de tabela')
const ana = demo.staff.find((person) => person.id === 'stf_ana')
const corte = demo.services.find((service) => service.id === 'srv_corte_f')
assert(corte !== undefined && commissionFor(ana, [{ name: corte.name, qty: 1, price: corte.price, kind: 'service' }], 0) === 56, 'comissão de 40%')
assert(demo.sales.some((sale) => sale.commission > 0), 'vendas da demo têm comissão')
assert(demo.clients.find((client) => client.id === 'cli_marina')?.allergies === 'Amônia', 'alergia da Marina')
assert(demo.giftCards.some((card) => card.code === 'LUME30' && card.balance === 30), 'vale da demo')

const wide = { width: 600, height: 200 }
const fitted = logoBox(wide, { zoom: 1, panX: 0, panY: 0 }, 280)
assert(fitted.x >= -1e-6 && fitted.y >= -1e-6, 'logo horizontal cabe no quadro')
assert(fitted.x + fitted.w <= 280 + 1e-6 && fitted.y + fitted.h <= 280 + 1e-6, 'logo horizontal não passa do quadro')
const square = logoBox({ width: 400, height: 400 }, { zoom: 1, panX: 0, panY: 0 }, 512)
assert(Math.abs(square.x) < 1e-6 && Math.abs(square.y) < 1e-6 && Math.abs(square.w - 512) < 1e-6, 'logo quadrado preenche')
const preview = logoBox(wide, { zoom: 1.4, panX: 0.08, panY: -0.05 }, 280)
const output = logoBox(wide, { zoom: 1.4, panX: 0.08, panY: -0.05 }, 512)
assert(Math.abs(preview.x / 280 - output.x / 512) < 1e-9, 'enquadramento igual na prévia e no arquivo')
assert(Math.abs(preview.y / 280 - output.y / 512) < 1e-9, 'posição igual na prévia e no arquivo')
assert(Math.abs(preview.w / 280 - output.w / 512) < 1e-9, 'largura igual na prévia e no arquivo')
const tight = logoBox(wide, { zoom: 3, panX: 0, panY: 0 }, 512)
assert(tight.x <= 1e-6 && tight.y <= 1e-6 && tight.x + tight.w >= 512 - 1e-6 && tight.y + tight.h >= 512 - 1e-6, 'zoom cobre o quadro')
const held = clampPan(wide, 1, 40, -40)
const heldBox = logoBox(wide, { zoom: 1, ...held }, 100)
const overlapW = Math.min(heldBox.x + heldBox.w, 100) - Math.max(heldBox.x, 0)
const overlapH = Math.min(heldBox.y + heldBox.h, 100) - Math.max(heldBox.y, 0)
assert(overlapW > 1 && overlapH > 1, 'o arraste mantém a imagem no quadro')

const banner = { width: 640, height: 320 }
assert(!logoClearsRadius(banner, 1, LOGO_SLOT_RADIUS), 'logo horizontal na escala cheia encosta na curva')
const bannerZoom = logoFitZoom(banner)
assert(bannerZoom < 1 && bannerZoom >= 0.4, 'logo horizontal começa menor que a escala cheia')
assert(logoClearsRadius(banner, bannerZoom, LOGO_SLOT_RADIUS), 'escala inicial cabe no quadrado visível')
const squareZoom = logoFitZoom({ width: 500, height: 500 })
assert(logoClearsRadius({ width: 500, height: 500 }, squareZoom, LOGO_SLOT_RADIUS), 'logo quadrado também cabe na curva')
const strip = { width: 900, height: 180 }
assert(logoFitZoom(strip) === 1 && logoClearsRadius(strip, 1, LOGO_SLOT_RADIUS), 'logo bem largo já cabe inteiro')

console.log('ok')
