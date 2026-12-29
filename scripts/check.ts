import { destinationNumber, evolutionSendRequest, handleWhatsappTest, instanceNameFor, WHATSAPP_TEST_NUMBER, WHATSAPP_TEST_SALON_SLUG, WHATSAPP_UNAVAILABLE as HANDLER_UNAVAILABLE } from '../supabase/functions/whatsapp-teste/handler.ts'
import { addDays, parseMin, ymd } from '../src/format.ts'
import { fillWhatsappTemplate, nextVisitFields, WHATSAPP_SERVER, WHATSAPP_UNAVAILABLE, whatsappCanManage } from '../src/whatsapp.ts'
import { FIRST_BATCH, FOUNDER_PRICE_CENTS, accessOf, bookingSlug, formatCents, isFirstBatchSalon, isPilotMonitor, needsOwnerSetup, planForSalon, showsSupabaseDevSections, slugOk, slugify, trialBannerText, trialDaysLeft } from '../src/trial.ts'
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

assert(slugify('Estúdio ILLUMINA') === 'estudio-illumina', 'slug do estúdio')
assert(slugOk('estudio-illumina') && !slugOk('A') && !slugOk('-salao') && !slugOk('Salao'), 'formato do endereço')
assert(trialDaysLeft('2027-01-22T15:00:00.000Z', new Date('2026-12-23T15:00:00.000Z')) === 30, '30 dias de teste')
assert(trialBannerText(5) === 'Teste grátis: faltam 5 dias', 'faixa de 5 dias')
assert(trialBannerText(1) === 'Teste grátis: falta 1 dia', 'faixa de 1 dia')
assert(trialBannerText(0) === 'Teste grátis: termina hoje', 'faixa de hoje')
const futureTrial = accessOf({ status: 'trial', trialEndsAt: '2099-01-01T00:00:00.000Z', paidUntil: null }, true, Date.parse('2026-12-23T12:00:00.000Z'))
assert(futureTrial.canWrite && futureTrial.status === 'trial' && futureTrial.daysLeft !== null && futureTrial.daysLeft > 7, 'teste aberto escreve')
const pastTrial = accessOf({ status: 'trial', trialEndsAt: '2020-01-01T00:00:00.000Z', paidUntil: null }, true, Date.parse('2026-12-23T12:00:00.000Z'))
assert(!pastTrial.canWrite && pastTrial.status === 'expired', 'teste vencido não escreve')
const paid = accessOf({ status: 'active', trialEndsAt: null, paidUntil: null }, true)
assert(paid.canWrite && paid.status === 'active', 'ativo sem prazo escreve')
const lapsed = accessOf({ status: 'active', trialEndsAt: null, paidUntil: '2020-01-01T00:00:00.000Z' }, true, Date.parse('2026-12-23T12:00:00.000Z'))
assert(!lapsed.canWrite && lapsed.status === 'expired', 'plano vencido não escreve')
assert(bookingSlug('#agendar') === '' && bookingSlug('#agendar/Estudio') === 'estudio' && bookingSlug('#agenda') === null, 'rota pública')
for (const name of FIRST_BATCH) {
  const plan = planForSalon([name])
  assert(isFirstBatchSalon(name) && plan.founder && plan.cents === FOUNDER_PRICE_CENTS, `fundador ${name}`)
}
assert(planForSalon(['estudio illumina']).cents === FOUNDER_PRICE_CENTS, 'fundador sem acento')
assert(!isFirstBatchSalon('Outro Salão') && !isFirstBatchSalon(''), 'fora do lote')
const common = planForSalon(['Outro Salão'])
assert(!common.founder && common.cents === 5900 && common.label === 'Mensal R$ 59', 'plano comum')
assert(formatCents(4900) === 'R$ 49,00' && formatCents(9900) === 'R$ 99,00' && formatCents(14900) === 'R$ 149,00' && formatCents(null) === '—', 'preço formatado')
assert(needsOwnerSetup({ usingSupabase: true, email: 'a@salao.com', members: [{ email: 'a@salao.com', role: 'owner' }], business: { status: 'trial', slug: '', name: 'Meu salão' } }), 'dono novo completa o salão')
assert(!needsOwnerSetup({ usingSupabase: true, email: 'b@salao.com', members: [{ email: 'b@salao.com', role: 'employee' }], business: { status: 'trial', slug: '', name: 'Meu salão' } }), 'equipe não passa pelo cadastro do dono')
assert(isPilotMonitor('  EvoluaLab.Gestao@gmail.com '), 'administrador do piloto')
assert(!isPilotMonitor('outro@evolua.test') && !isPilotMonitor(''), 'outras contas não são o administrador')
assert(showsSupabaseDevSections('cliente@salao.com', 'studio-demo-evolua'), 'salão demo vê as seções do Supabase')
assert(showsSupabaseDevSections('cliente@salao.com', ' Studio-Demo-Evolua '), 'slug do demo ignora caixa e espaço')
assert(showsSupabaseDevSections('evolualab.gestao@gmail.com', 'salao-piloto'), 'administrador vê as seções em qualquer salão')
assert(!showsSupabaseDevSections('cliente@salao.com', 'salao-piloto'), 'piloto não vê as seções do Supabase')
assert(!showsSupabaseDevSections('cliente@salao.com', 'studio-bella-demo'), 'outro slug de demonstração não libera')
assert(!showsSupabaseDevSections('cliente@salao.com', ''), 'salão sem endereço não vê as seções')
assert(!showsSupabaseDevSections(null, null), 'sem sessão não vê as seções')

assert(WHATSAPP_TEST_SALON_SLUG === 'studio-demo-evolua', 'slug fixo do teste')
assert(WHATSAPP_SERVER === 'http://127.0.0.1:8791', 'o WhatsApp fala só com o localhost')
assert(WHATSAPP_TEST_NUMBER === '5551984806854', 'destinatário fixo do teste')
assert(WHATSAPP_UNAVAILABLE === HANDLER_UNAVAILABLE, 'a frase de indisponível é a mesma')
assert(whatsappCanManage(false, 'a@salao.com', []), 'sem Supabase a pessoa do salão administra')
assert(whatsappCanManage(true, 'Dono@Salao.com', [{ email: 'dono@salao.com', role: 'owner' }]), 'dono administra')
assert(whatsappCanManage(true, 'socio@salao.com', [{ email: 'socio@salao.com', role: 'partner' }]), 'sócio administra')
assert(!whatsappCanManage(true, 'emp@salao.com', [{ email: 'emp@salao.com', role: 'employee' }]), 'empregado não administra')
assert(!whatsappCanManage(true, 'fora@salao.com', [{ email: 'dono@salao.com', role: 'owner' }]), 'quem não é do salão não administra')

const demoBusiness = '11111111-1111-4111-8111-111111111111'
const realBusiness = '22222222-2222-4222-8222-222222222222'
const demoInstance = instanceNameFor(demoBusiness, 'studio-demo-evolua', 'studioevo-teste')
const realInstance = instanceNameFor(realBusiness, 'salao-real', 'studioevo-teste')
assert(demoInstance === 'studioevo-teste', 'demo fica na instância de teste')
assert(realInstance === 'sevo-22222222222242228222222222222222' && realInstance !== demoInstance, 'salão real ganha instância própria')
assert(destinationNumber(' Studio-Demo-Evolua ', '11988887777') === '5551984806854', 'demo ignora o telefone da ficha')
assert(destinationNumber('salao-real', '(11) 98888-7777') === '5511988887777', 'salão real usa o telefone da ficha')

const testConfig = {
  evolutionBaseUrl: 'http://127.0.0.1:8080/',
  evolutionInstance: 'studioevo-teste',
  evolutionApiKey: 'chave-local',
  supabaseUrl: 'http://banco.local',
  supabaseAnonKey: 'anon',
}
const outgoing = evolutionSendRequest(testConfig, demoBusiness, 'studio-demo-evolua', '11988887777', '  oi Rodrigo  ')
assert(outgoing.url === 'http://127.0.0.1:8080/message/sendText/studioevo-teste', 'url da instância local')
const outgoingBody = JSON.parse(outgoing.body) as { number: string; text: string }
assert(outgoingBody.number === '5551984806854' && outgoingBody.text === 'oi Rodrigo', 'corpo sem telefone escolhido pelo cliente')
assert(!('phone' in outgoingBody), 'o corpo não aceita outro campo de telefone')
const realOutgoing = evolutionSendRequest(testConfig, realBusiness, 'salao-real', '11988887777', 'oi')
assert(realOutgoing.url.endsWith('/message/sendText/sevo-22222222222242228222222222222222'), 'salão real não usa a instância de teste')
assert(JSON.parse(realOutgoing.body).number === '5511988887777', 'salão real manda para o cliente')

const fields = nextVisitFields('Ana Souza', 'c1', [
  { clientId: 'c1', date: '2020-01-01', start: '09:00', status: 'booked', serviceId: 's1' },
  { clientId: 'c1', date: '2026-12-30', start: '15:00', status: 'cancelled', serviceId: 's1' },
  { clientId: 'c2', date: '2026-12-30', start: '10:00', status: 'booked', serviceId: 's1' },
  { clientId: 'c1', date: '2026-12-30', start: '16:00', status: 'booked', serviceId: 's1' },
  { clientId: 'c1', date: '2026-12-31', start: '11:30', status: 'confirmed', serviceId: 's2' },
], [
  { id: 's1', name: 'Corte' },
  { id: 's2', name: 'Cor' },
], new Date(2026, 11, 29, 12, 0))
assert(fields.nome === 'Ana' && fields.hora === '16:00' && fields.servico === 'Corte' && fields.data.includes('30'), 'próximo horário preenche o modelo')
const filled = fillWhatsappTemplate('Oi {nome}, {servico} {data} às {hora}.', fields)
assert(filled.includes('Ana') && filled.includes('Corte') && filled.includes('16:00') && !filled.includes('{servico}'), 'variáveis do modelo')

const calls: string[] = []
function authBody(slug: string, businessId: string, canManage = true) {
  return JSON.stringify({
    business_id: businessId,
    user_id: '33333333-3333-4333-8333-333333333333',
    slug,
    can_manage: canManage,
    instance_name: 'sevo-hack',
  })
}
const demoFetch = async (input: string, init?: RequestInit) => {
  calls.push(`${init?.method || 'GET'} ${input} ${init?.body || ''}`)
  if (input.endsWith('/rpc/app_whatsapp_autorizar')) return new Response(authBody('studio-demo-evolua', demoBusiness), { status: 200 })
  if (input.endsWith('/rpc/app_whatsapp_destino')) return new Response(JSON.stringify({ client_id: 'cli-1', name: 'Ana', phone: '11988887777' }), { status: 200 })
  if (input.includes('/instance/connectionState/')) return new Response(JSON.stringify({ instance: { state: 'open' } }), { status: 200 })
  if (input.includes('/message/sendText/')) return new Response(JSON.stringify({ key: { id: 'msg' } }), { status: 201 })
  if (input.endsWith('/rpc/app_whatsapp_registrar')) return new Response(JSON.stringify({ id: 'log' }), { status: 200 })
  return new Response('inesperado', { status: 500 })
}
const sent = await handleWhatsappTest(
  new Request('http://127.0.0.1:8791/enviar', {
    method: 'POST',
    headers: { origin: 'https://studioevo-erp.vercel.app', 'content-type': 'application/json' },
    body: JSON.stringify({
      token: 'a'.repeat(64),
      clientId: 'cli-1',
      message: 'Oi do teste',
      number: '5500000000000',
    }),
  }),
  { config: testConfig, fetchImpl: demoFetch },
)
const sentBody = await sent.json() as { ok: boolean }
assert(sent.status === 200 && sentBody.ok, 'envio do demo passa pela função')
assert(sent.headers.get('access-control-allow-origin') === 'https://studioevo-erp.vercel.app', 'o site publicado pode chamar o localhost')
const evolutionCall = calls.find((call) => call.includes('/message/sendText/')) || ''
assert(evolutionCall.includes('/message/sendText/studioevo-teste') && evolutionCall.includes('"number":"5551984806854"') && !evolutionCall.includes('5500000000000') && !evolutionCall.includes('5511988887777'), 'demo ignora ficha e pedido')
assert(calls.some((call) => call.includes('/rpc/app_whatsapp_registrar') && call.includes('"p_client_id":"cli-1"') && call.includes('"p_status":"enviada"')), 'o envio entra no histórico')

calls.length = 0
const realFetch = async (input: string, init?: RequestInit) => {
  calls.push(`${init?.method || 'GET'} ${input} ${init?.body || ''}`)
  if (input.endsWith('/rpc/app_whatsapp_autorizar')) return new Response(authBody('salao-real', realBusiness), { status: 200 })
  if (input.endsWith('/rpc/app_whatsapp_destino')) return new Response(JSON.stringify({ client_id: 'cli-real', phone: '11977776666' }), { status: 200 })
  if (input.includes('/instance/connectionState/')) return new Response(JSON.stringify({ instance: { state: 'open' } }), { status: 200 })
  if (input.includes('/message/sendText/')) return new Response(JSON.stringify({ key: { id: 'msg' } }), { status: 201 })
  if (input.endsWith('/rpc/app_whatsapp_registrar')) return new Response(JSON.stringify({ id: 'log' }), { status: 200 })
  return new Response('inesperado', { status: 500 })
}
const realSent = await handleWhatsappTest(
  new Request('http://127.0.0.1:8791/enviar', {
    method: 'POST',
    headers: { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' },
    body: JSON.stringify({ token: 'e'.repeat(64), clientId: 'cli-real', message: 'oi real', number: '5500000000000' }),
  }),
  { config: testConfig, fetchImpl: realFetch },
)
assert(realSent.status === 200 && (await realSent.json() as { ok: boolean }).ok, 'salão real envia')
const realCall = calls.find((call) => call.includes('/message/sendText/')) || ''
assert(realCall.includes('/message/sendText/sevo-22222222222242228222222222222222') && realCall.includes('"number":"5511977776666"') && !realCall.includes('studioevo-teste') && !realCall.includes('5500000000000'), 'salão real não herda o número de teste')

calls.length = 0
const otherFetch = async (input: string) => {
  calls.push(input)
  if (input.endsWith('/rpc/app_whatsapp_autorizar')) {
    return new Response(JSON.stringify({ message: 'Sessão inválida' }), { status: 400 })
  }
  return new Response('não devia', { status: 500 })
}
const blocked = await handleWhatsappTest(
  new Request('http://127.0.0.1:8791/enviar', {
    method: 'POST',
    body: JSON.stringify({ token: 'b'.repeat(64), clientId: 'cli-2', message: 'não' }),
  }),
  { config: testConfig, fetchImpl: otherFetch },
)
assert(blocked.status === 401, 'sessão de outro lugar não envia')
assert(!calls.some((call) => call.includes('/message/sendText/')), 'sessão inválida não chega na Evolution')

calls.length = 0
const crossFetch = async (input: string, init?: RequestInit) => {
  calls.push(`${init?.method || 'GET'} ${input} ${init?.body || ''}`)
  if (input.endsWith('/rpc/app_whatsapp_autorizar')) return new Response(authBody('salao-a', demoBusiness), { status: 200 })
  if (input.endsWith('/rpc/app_whatsapp_destino')) return new Response(JSON.stringify({ message: 'Cliente de outro salão' }), { status: 400 })
  return new Response('não devia', { status: 500 })
}
const cross = await handleWhatsappTest(
  new Request('http://127.0.0.1:8791/enviar', {
    method: 'POST',
    headers: { origin: 'https://studioevo-erp.vercel.app' },
    body: JSON.stringify({ token: 'f'.repeat(64), clientId: 'cli-do-outro', message: 'invasão', number: '5511999999999' }),
  }),
  { config: testConfig, fetchImpl: crossFetch },
)
assert(cross.status === 403, 'cliente de outro salão não recebe')
assert(!calls.some((call) => call.includes('/message/sendText/') || call.includes('/rpc/app_whatsapp_registrar')), 'envio cruzado não sai nem grava')

calls.length = 0
const staffFetch = async (input: string) => {
  calls.push(input)
  if (input.endsWith('/rpc/app_whatsapp_autorizar')) return new Response(authBody('salao-real', realBusiness, false), { status: 200 })
  return new Response('não devia', { status: 500 })
}
const staffPair = await handleWhatsappTest(
  new Request('http://127.0.0.1:8791/parear', {
    method: 'POST',
    body: JSON.stringify({ token: 'g'.repeat(64) }),
  }),
  { config: testConfig, fetchImpl: staffFetch },
)
assert(staffPair.status === 403, 'empregado não pareia')
assert(!calls.some((call) => call.includes('/instance/')), 'empregado não mexe na Evolution')

const foreign = await handleWhatsappTest(
  new Request('http://127.0.0.1:8791/enviar', {
    method: 'POST',
    headers: { origin: 'https://exemplo.invalid' },
    body: JSON.stringify({ token: 'c'.repeat(64), clientId: 'cli-3', message: 'não' }),
  }),
  { config: testConfig, fetchImpl: otherFetch },
)
assert(foreign.status === 403, 'origem de fora não chama o servidor')

calls.length = 0
const waitingFetch = async (input: string, init?: RequestInit) => {
  calls.push(`${init?.method || 'GET'} ${input}`)
  if (input.endsWith('/rpc/app_whatsapp_autorizar')) return new Response(authBody('studio-demo-evolua', demoBusiness), { status: 200 })
  if (input.endsWith('/rpc/app_whatsapp_destino')) return new Response(JSON.stringify({ phone: '11900000000' }), { status: 200 })
  if (input.includes('/instance/connectionState/')) return new Response(JSON.stringify({ instance: { state: 'connecting' } }), { status: 200 })
  if (input.endsWith('/rpc/app_whatsapp_registrar')) return new Response(JSON.stringify({ id: 'log' }), { status: 200 })
  return new Response('não devia enviar', { status: 500 })
}
const waiting = await handleWhatsappTest(
  new Request('http://127.0.0.1:8791/enviar', {
    method: 'POST',
    headers: { origin: 'http://127.0.0.1:5173', 'content-type': 'application/json' },
    body: JSON.stringify({ token: 'd'.repeat(64), clientId: 'cli-4', message: 'ainda não' }),
  }),
  { config: testConfig, fetchImpl: waitingFetch },
)
const waitingBody = await waiting.json() as { ok: boolean; error?: string }
assert(waiting.status === 200 && waitingBody.ok === false && (waitingBody.error || '').includes('QR'), 'sem parear, o envio avisa o QR')
assert(!calls.some((call) => call.includes('/message/sendText/')), 'sem parear, a Evolution não recebe envio')
assert(calls.some((call) => call.includes('connectionState/studioevo-teste')), 'o demo consulta a instância de teste')

console.log('ok')
