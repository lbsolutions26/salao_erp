// Servidor local do WhatsApp. A chave da Evolution fica só no ambiente.
// O salão demo (studio-demo-evolua) só envia para o número de teste,
// qualquer telefone que o navegador ou a ficha mandem.

export const WHATSAPP_TEST_SALON_SLUG = 'studio-demo-evolua'
export const WHATSAPP_TEST_NUMBER = '5551984806854'
export const WHATSAPP_UNAVAILABLE = 'O WhatsApp deste salão ainda não está disponível neste computador.'

const ALLOWED_ORIGINS = new Set([
  'https://studioevo-erp.vercel.app',
  'https://salao-erp.vercel.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
])

export type WhatsappTestConfig = {
  evolutionBaseUrl: string
  evolutionInstance: string
  evolutionApiKey: string
  supabaseUrl: string
  supabaseAnonKey: string
}

export type WhatsappSendLog = {
  businessId: string
  userId: string
  clientId: string
  message: string
  status: 'enviada' | 'erro'
  detail: string
}

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>

export type WhatsappTestDeps = {
  config: WhatsappTestConfig
  fetchImpl?: FetchImpl
  onLog?: (row: WhatsappSendLog) => Promise<void>
}

type AuthOk = {
  businessId: string
  userId: string
  slug: string
  canManage: boolean
}

type RpcFail = { ok: false; status: number; body: string }
type RpcOk = { ok: true; data: unknown }

export function isDemoSlug(slug: string) {
  return slug.trim().toLowerCase() === WHATSAPP_TEST_SALON_SLUG
}

export function instanceNameFor(businessId: string, slug: string, demoInstance: string) {
  if (isDemoSlug(slug)) {
    const name = demoInstance.trim()
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('Instância de teste inválida')
    return name
  }
  const compact = businessId.replace(/-/g, '').toLowerCase()
  if (!/^[0-9a-f]{32}$/.test(compact)) throw new Error('Salão inválido')
  const name = `sevo-${compact}`
  if (name === demoInstance.trim()) throw new Error('Instância reservada')
  return name
}

export function destinationNumber(slug: string, clientPhone: string) {
  if (isDemoSlug(slug)) return WHATSAPP_TEST_NUMBER
  let digits = clientPhone.replace(/\D/g, '')
  if (digits.startsWith('0')) digits = digits.replace(/^0+/, '')
  if (digits && !digits.startsWith('55')) digits = `55${digits}`
  if (digits.length < 12 || digits.length > 15) throw new Error('O cliente não tem um telefone válido')
  return digits
}

export function evolutionSendRequest(
  config: WhatsappTestConfig,
  businessId: string,
  slug: string,
  clientPhone: string,
  text: string,
) {
  const instance = instanceNameFor(businessId, slug, config.evolutionInstance)
  const number = destinationNumber(slug, clientPhone)
  const base = config.evolutionBaseUrl.replace(/\/$/, '')
  const message = text.trim()
  if (!base || !config.evolutionApiKey) throw new Error('Configuração local da Evolution incompleta')
  if (!message) throw new Error('A mensagem está vazia')
  if (message.length > 4000) throw new Error('A mensagem passa de 4000 caracteres')
  return {
    url: `${base}/message/sendText/${encodeURIComponent(instance)}`,
    headers: {
      apikey: config.evolutionApiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ number, text: message }),
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  })
}

function withCors(response: Response, origin: string) {
  const headers = new Headers(response.headers)
  headers.set('access-control-allow-private-network', 'true')
  if (ALLOWED_ORIGINS.has(origin)) {
    headers.set('access-control-allow-origin', origin)
    headers.set('vary', 'origin')
    headers.set('access-control-allow-methods', 'GET, POST, OPTIONS')
    headers.set('access-control-allow-headers', 'content-type')
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function clip(value: string, max: number) {
  const text = value.replace(/\s+/g, ' ').trim()
  return text.length <= max ? text : text.slice(0, max)
}

function postgresMessage(body: string) {
  try {
    const parsed = JSON.parse(body) as { message?: unknown }
    if (typeof parsed.message === 'string' && parsed.message.trim()) return parsed.message.trim()
  } catch {
    /* corpo não é json */
  }
  return clip(body, 300) || 'Falha ao falar com o banco'
}

function httpStatus(message: string) {
  if (/sessão inválida/i.test(message)) return 401
  return 403
}

async function rpc(config: WhatsappTestConfig, fetchImpl: FetchImpl, name: string, args: Record<string, unknown>): Promise<RpcOk | RpcFail> {
  const response = await fetchImpl(`${config.supabaseUrl.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: config.supabaseAnonKey,
      authorization: `Bearer ${config.supabaseAnonKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(args),
  })
  const body = await response.text()
  if (!response.ok) return { ok: false, status: response.status, body }
  return { ok: true, data: body ? JSON.parse(body) : null }
}

function asRecord(value: unknown) {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

function textOf(value: unknown) {
  return typeof value === 'string' ? value.trim() : ''
}

async function authorize(config: WhatsappTestConfig, fetchImpl: FetchImpl, token: string): Promise<{ ok: true; auth: AuthOk } | { ok: false; status: number; error: string }> {
  const primary = await rpc(config, fetchImpl, 'app_whatsapp_autorizar', { p_token: token })
  if (!primary.ok) {
    const message = postgresMessage(primary.body)
    if (primary.status === 404 && primary.body.includes('PGRST202')) {
      return { ok: false, status: 503, error: WHATSAPP_UNAVAILABLE }
    }
    return { ok: false, status: httpStatus(message), error: message }
  }
  const row = asRecord(primary.data)
  const businessId = textOf(row.business_id)
  const userId = textOf(row.user_id)
  const slug = textOf(row.slug)
  if (!businessId || !userId) return { ok: false, status: 403, error: 'Sem salão nesta conta' }
  return {
    ok: true,
    auth: {
      businessId,
      userId,
      slug,
      canManage: row.can_manage === true,
    },
  }
}

function evolutionDetail(status: number, body: string, apiKey: string) {
  let message = body
  try {
    const parsed = JSON.parse(body) as { message?: unknown; error?: unknown; response?: { message?: unknown } }
    const candidate = parsed.response?.message ?? parsed.message ?? parsed.error
    if (typeof candidate === 'string') message = candidate
    else if (Array.isArray(candidate)) message = candidate.map((item) => String(item)).join('; ')
  } catch {
    /* mantém o texto */
  }
  if (apiKey) message = message.split(apiKey).join('[chave]')
  return clip(`${status} ${message}`, 1000)
}

function mapState(raw: string): 'disconnected' | 'connecting' | 'connected' {
  const value = raw.trim().toLowerCase()
  if (value === 'open') return 'connected'
  if (value === 'connecting' || value === 'qr' || value === 'qrcode') return 'connecting'
  return 'disconnected'
}

function stateFromPayload(payload: unknown) {
  const row = asRecord(payload)
  const instance = asRecord(row.instance)
  const raw = instance.state ?? row.state ?? row.status
  return typeof raw === 'string' ? raw.trim().toLowerCase() : ''
}

function qrImage(payload: unknown) {
  const row = asRecord(payload)
  const nested = asRecord(row.qrcode)
  const raw = textOf(row.base64) || textOf(nested.base64)
  if (!raw) return ''
  if (raw.startsWith('data:image/')) return raw
  return `data:image/png;base64,${raw}`
}

function connectedNumber(payload: unknown) {
  const rows = Array.isArray(payload) ? payload : [payload]
  for (const item of rows) {
    const row = asRecord(item)
    const nested = asRecord(row.instance)
    const raw = [row.number, row.ownerJid, nested.owner, nested.ownerJid].find((value) => typeof value === 'string') 
    if (typeof raw !== 'string') continue
    const digits = raw.replace(/\D/g, '')
    if (digits) return digits.slice(0, 20)
  }
  return ''
}

async function readInstanceState(config: WhatsappTestConfig, fetchImpl: FetchImpl, instance: string) {
  const base = config.evolutionBaseUrl.replace(/\/$/, '')
  const response = await fetchImpl(`${base}/instance/connectionState/${encodeURIComponent(instance)}`, {
    headers: { apikey: config.evolutionApiKey },
  })
  const body = await response.text()
  if (!response.ok) return ''
  return stateFromPayload(JSON.parse(body))
}

async function ensureInstance(config: WhatsappTestConfig, fetchImpl: FetchImpl, instance: string, demo: boolean) {
  const state = await readInstanceState(config, fetchImpl, instance)
  if (state || demo) return state
  const base = config.evolutionBaseUrl.replace(/\/$/, '')
  const created = await fetchImpl(`${base}/instance/create`, {
    method: 'POST',
    headers: {
      apikey: config.evolutionApiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      instanceName: instance,
      integration: 'WHATSAPP-BAILEYS',
      qrcode: true,
    }),
  })
  const body = await created.text()
  if (!created.ok && created.status !== 403 && created.status !== 409 && !/already|exist/i.test(body)) {
    throw new Error(evolutionDetail(created.status, body, config.evolutionApiKey))
  }
  return readInstanceState(config, fetchImpl, instance)
}

async function readConnectedNumber(config: WhatsappTestConfig, fetchImpl: FetchImpl, instance: string) {
  const base = config.evolutionBaseUrl.replace(/\/$/, '')
  const response = await fetchImpl(`${base}/instance/fetchInstances?instanceName=${encodeURIComponent(instance)}`, {
    headers: { apikey: config.evolutionApiKey },
  })
  if (!response.ok) return ''
  return connectedNumber(JSON.parse(await response.text()))
}

async function saveConnection(
  config: WhatsappTestConfig,
  fetchImpl: FetchImpl,
  token: string,
  state: 'disconnected' | 'connecting' | 'connected',
  number: string,
) {
  const saved = await rpc(config, fetchImpl, 'app_whatsapp_definir_conexao', {
    p_token: token,
    p_state: state,
    p_number: number,
  })
  if (!saved.ok) {
    const message = postgresMessage(saved.body)
    return { ok: false as const, status: httpStatus(message), error: message }
  }
  return { ok: true as const }
}

async function record(
  deps: WhatsappTestDeps,
  fetchImpl: FetchImpl,
  token: string,
  row: WhatsappSendLog,
) {
  const saved = await rpc(deps.config, fetchImpl, 'app_whatsapp_registrar', {
    p_token: token,
    p_client_id: row.clientId,
    p_direction: 'out',
    p_body: row.message,
    p_status: row.status,
    p_detail: row.detail,
  })
  if (saved.ok) return 'remoto' as const
  if (deps.onLog) {
    await deps.onLog(row)
    return 'local' as const
  }
  return 'falhou' as const
}

function qrPage(instance: string, state: string, image: string, problem: string) {
  const figure = image
    ? `<img alt="QR Code da instância ${escapeHtml(instance)}" src="${image}">`
    : `<p>${escapeHtml(problem || 'O QR ainda não chegou. Esta página atualiza sozinha.')}</p>`
  const html = `<!doctype html>
<html lang="pt-BR">
<meta charset="utf-8">
<meta http-equiv="refresh" content="20">
<title>QR do WhatsApp studioevo</title>
<style>
  body { font-family: "Segoe UI", sans-serif; background: #F8F7F5; color: #101111; margin: 0; }
  main { max-width: 420px; margin: 32px auto; padding: 0 16px; }
  img { width: 280px; height: 280px; background: white; }
  small { color: #23484B; }
</style>
<main>
  <h1>Parear o WhatsApp</h1>
  <p>Instância <strong>${escapeHtml(instance)}</strong></p>
  <p>Estado: <strong>${escapeHtml(state || 'desconhecido')}</strong></p>
  ${figure}
  <p>No celular: WhatsApp, Aparelhos conectados, Conectar aparelho, e leia este QR.</p>
  <small>Esta página só existe em 127.0.0.1 e atualiza a cada 20 segundos.</small>
</main>
</html>`
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}

async function localQrPage(deps: WhatsappTestDeps, fetchImpl: FetchImpl) {
  const config = deps.config
  const instance = config.evolutionInstance.trim()
  if (!config.evolutionBaseUrl || !config.evolutionApiKey || !/^[a-z0-9-]+$/.test(instance)) {
    return qrPage(instance || 'teste', '', '', 'A Evolution API local não está configurada.')
  }
  const base = config.evolutionBaseUrl.replace(/\/$/, '')
  let state = ''
  let image = ''
  let problem = ''
  try {
    const [stateResponse, qrResponse] = await Promise.all([
      fetchImpl(`${base}/instance/connectionState/${encodeURIComponent(instance)}`, { headers: { apikey: config.evolutionApiKey } }),
      fetchImpl(`${base}/instance/connect/${encodeURIComponent(instance)}`, { headers: { apikey: config.evolutionApiKey } }),
    ])
    if (stateResponse.ok) state = stateFromPayload(JSON.parse(await stateResponse.text()))
    else problem = 'A Evolution API não devolveu o estado da instância.'
    if (qrResponse.ok) image = qrImage(JSON.parse(await qrResponse.text()))
  } catch {
    problem = 'A Evolution API local não respondeu.'
  }
  return qrPage(instance, state, image, problem)
}

async function readJson(request: Request) {
  try {
    return asRecord(await request.json())
  } catch {
    return null
  }
}

function tokenOf(payload: Record<string, unknown> | null) {
  return textOf(payload?.token)
}

export async function handleWhatsappTest(request: Request, deps: WhatsappTestDeps): Promise<Response> {
  const origin = request.headers.get('origin') ?? ''
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ ok: false, error: 'Origem não permitida' }, 403)
  if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }), origin)

  const url = new URL(request.url)
  const fetchImpl = deps.fetchImpl ?? ((input, init) => fetch(input, init))
  if (request.method === 'GET' && url.pathname === '/health') {
    return withCors(json({ ok: true, service: 'whatsapp' }), origin)
  }
  if (request.method === 'GET' && url.pathname === '/qr') {
    return withCors(await localQrPage(deps, fetchImpl), origin)
  }

  const routes = new Set(['/conexao', '/parear', '/desconectar', '/enviar'])
  if (request.method !== 'POST' || !routes.has(url.pathname)) {
    return withCors(json({ ok: false, error: 'Não encontrado' }, 404), origin)
  }

  const payload = await readJson(request)
  if (!payload) return withCors(json({ ok: false, error: 'Pedido inválido' }, 400), origin)
  const token = tokenOf(payload)
  if (token.length < 32) return withCors(json({ ok: false, error: 'Sessão inválida' }, 401), origin)

  const config = deps.config
  if (!config.supabaseUrl || !config.supabaseAnonKey || !config.evolutionBaseUrl || !config.evolutionApiKey) {
    return withCors(json({ ok: false, error: WHATSAPP_UNAVAILABLE }, 503), origin)
  }

  let auth: AuthOk
  try {
    const allowed = await authorize(config, fetchImpl, token)
    if (!allowed.ok) return withCors(json({ ok: false, error: allowed.error }, allowed.status), origin)
    auth = allowed.auth
  } catch {
    return withCors(json({ ok: false, error: WHATSAPP_UNAVAILABLE }, 503), origin)
  }

  let instance = ''
  try {
    instance = instanceNameFor(auth.businessId, auth.slug, config.evolutionInstance)
  } catch {
    return withCors(json({ ok: false, error: WHATSAPP_UNAVAILABLE }, 503), origin)
  }
  const demo = isDemoSlug(auth.slug)

  if (url.pathname === '/conexao') {
    try {
      const raw = await readInstanceState(config, fetchImpl, instance)
      let state = mapState(raw)
      let number = ''
      if (state === 'connected') number = await readConnectedNumber(config, fetchImpl, instance)
      if (auth.canManage) {
        const saved = await saveConnection(config, fetchImpl, token, state, number)
        if (!saved.ok) return withCors(json({ ok: false, error: saved.error }, saved.status), origin)
      }
      return withCors(json({ ok: true, state, connectedNumber: number }), origin)
    } catch {
      return withCors(json({ ok: false, error: WHATSAPP_UNAVAILABLE }, 503), origin)
    }
  }

  if (url.pathname === '/parear' || url.pathname === '/desconectar') {
    if (!auth.canManage) {
      return withCors(json({ ok: false, error: 'Sem permissão para o WhatsApp deste salão' }, 403), origin)
    }
  }

  if (url.pathname === '/desconectar') {
    try {
      const base = config.evolutionBaseUrl.replace(/\/$/, '')
      await fetchImpl(`${base}/instance/logout/${encodeURIComponent(instance)}`, {
        method: 'DELETE',
        headers: { apikey: config.evolutionApiKey },
      })
      const saved = await saveConnection(config, fetchImpl, token, 'disconnected', '')
      if (!saved.ok) return withCors(json({ ok: false, error: saved.error }, saved.status), origin)
      return withCors(json({ ok: true, state: 'disconnected', connectedNumber: '' }), origin)
    } catch {
      return withCors(json({ ok: false, error: WHATSAPP_UNAVAILABLE }, 503), origin)
    }
  }

  if (url.pathname === '/parear') {
    try {
      if (demo && !/^[a-z0-9-]+$/.test(instance)) {
        return withCors(json({ ok: false, error: WHATSAPP_UNAVAILABLE }, 503), origin)
      }
      const rawBefore = await ensureInstance(config, fetchImpl, instance, demo)
      if (demo && !rawBefore && !config.evolutionInstance.trim()) {
        return withCors(json({ ok: false, error: WHATSAPP_UNAVAILABLE }, 503), origin)
      }
      const base = config.evolutionBaseUrl.replace(/\/$/, '')
      const qrResponse = await fetchImpl(`${base}/instance/connect/${encodeURIComponent(instance)}`, {
        headers: { apikey: config.evolutionApiKey },
      })
      const qrBody = await qrResponse.text()
      const parsed = qrResponse.ok ? JSON.parse(qrBody) : {}
      const raw = stateFromPayload(parsed) || rawBefore
      let state = mapState(raw)
      const qr = state === 'connected' ? '' : qrImage(parsed)
      if (state === 'disconnected' && qr) state = 'connecting'
      let number = ''
      if (state === 'connected') number = await readConnectedNumber(config, fetchImpl, instance)
      const saved = await saveConnection(config, fetchImpl, token, state, number)
      if (!saved.ok) return withCors(json({ ok: false, error: saved.error }, saved.status), origin)
      if (!qrResponse.ok && state !== 'connected') {
        return withCors(json({ ok: false, error: WHATSAPP_UNAVAILABLE, state }, 503), origin)
      }
      return withCors(json({ ok: true, state, connectedNumber: number, qr }), origin)
    } catch {
      return withCors(json({ ok: false, error: WHATSAPP_UNAVAILABLE }, 503), origin)
    }
  }

  const clientId = textOf(payload.clientId)
  const message = textOf(payload.message)
  if (!clientId || clientId.length > 80) return withCors(json({ ok: false, error: 'Cliente inválido' }, 400), origin)
  if (!message || message.length > 4000) return withCors(json({ ok: false, error: 'A mensagem está vazia' }, 400), origin)

  const destination = await rpc(config, fetchImpl, 'app_whatsapp_destino', { p_token: token, p_client_id: clientId })
  if (!destination.ok) {
    const error = postgresMessage(destination.body)
    return withCors(json({ ok: false, error }, httpStatus(error)), origin)
  }
  const client = asRecord(destination.data)
  const clientPhone = textOf(client.phone)

  let sendStatus: 'enviada' | 'erro' = 'erro'
  let detail = ''
  try {
    const state = await readInstanceState(config, fetchImpl, instance)
    if (state && state !== 'open') {
      detail = clip(`estado ${state}: aguardando leitura do QR`, 1000)
    } else {
      const outgoing = evolutionSendRequest(config, auth.businessId, auth.slug, clientPhone, message)
      const sent = await fetchImpl(outgoing.url, { method: 'POST', headers: outgoing.headers, body: outgoing.body })
      const body = await sent.text()
      detail = evolutionDetail(sent.status, body, config.evolutionApiKey)
      sendStatus = sent.ok ? 'enviada' : 'erro'
    }
  } catch (error) {
    detail = clip(error instanceof Error ? error.message : 'Falha ao chamar a Evolution API', 1000)
  }

  const row: WhatsappSendLog = {
    businessId: auth.businessId,
    userId: auth.userId,
    clientId,
    message,
    status: sendStatus,
    detail,
  }
  let logged: 'remoto' | 'local' | 'falhou' = 'falhou'
  try {
    logged = await record(deps, fetchImpl, token, row)
  } catch {
    logged = 'falhou'
  }

  if (sendStatus === 'enviada') {
    return withCors(json({ ok: true, status: 'enviada', logged }), origin)
  }
  const waiting = /connection closed|not connected|disconnected|aguardando|close/i.test(detail)
  const error = waiting
    ? 'A instância ainda espera o QR. Nada foi entregue.'
    : detail.includes('telefone')
      ? 'O cliente não tem um telefone válido.'
      : 'A Evolution API não aceitou o envio.'
  return withCors(json({ ok: false, error, status: 'erro', logged }), origin)
}
