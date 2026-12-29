// Envio de teste da Evolution API. O destinatário é fixo: o servidor ignora
// qualquer telefone que o navegador mande. A chave fica só no ambiente.

export const WHATSAPP_TEST_SALON_SLUG = 'studio-demo-evolua'
export const WHATSAPP_TEST_NUMBER = '5551984806854'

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

export type WhatsappTestLog = {
  businessId: string
  userId: string
  noticeRef: string
  noticeTitle: string
  message: string
  status: 'ok' | 'erro'
  detail: string
}

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>

export type WhatsappTestDeps = {
  config: WhatsappTestConfig
  fetchImpl?: FetchImpl
  onLog?: (row: WhatsappTestLog) => Promise<void>
}

type AuthOk = { businessId: string; userId: string }
type RpcFail = { ok: false; status: number; body: string }
type RpcOk = { ok: true; data: unknown }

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

function missingFunction(failure: RpcFail) {
  return failure.status === 404 && failure.body.includes('PGRST202')
}

export function evolutionSendRequest(config: WhatsappTestConfig, text: string) {
  const base = config.evolutionBaseUrl.replace(/\/$/, '')
  const instance = config.evolutionInstance.trim()
  const message = text.trim()
  if (!base || !instance || !config.evolutionApiKey) throw new Error('Configuração local da Evolution incompleta')
  if (!/^[a-z0-9-]+$/.test(instance)) throw new Error('Nome da instância inválido')
  if (!message) throw new Error('A mensagem está vazia')
  if (message.length > 4000) throw new Error('A mensagem passa de 4000 caracteres')
  return {
    url: `${base}/message/sendText/${encodeURIComponent(instance)}`,
    headers: {
      apikey: config.evolutionApiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ number: WHATSAPP_TEST_NUMBER, text: message }),
  }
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

async function authorize(config: WhatsappTestConfig, fetchImpl: FetchImpl, token: string): Promise<{ ok: true; auth: AuthOk } | { ok: false; status: number; error: string }> {
  const primary = await rpc(config, fetchImpl, 'app_whatsapp_teste_autorizar', { p_token: token })
  if (primary.ok) {
    const row = primary.data as { business_id?: unknown; user_id?: unknown } | null
    const businessId = typeof row?.business_id === 'string' ? row.business_id : ''
    const userId = typeof row?.user_id === 'string' ? row.user_id : ''
    if (businessId && userId) return { ok: true, auth: { businessId, userId } }
    return { ok: false, status: 403, error: 'Este teste só existe no salão demo' }
  }
  if (!missingFunction(primary)) {
    const message = postgresMessage(primary.body)
    const status = /sessão inválida/i.test(message) ? 401 : 403
    return { ok: false, status, error: message }
  }

  const fallback = await rpc(config, fetchImpl, 'app_select', { p_token: token, p_table: 'businesses' })
  if (!fallback.ok) {
    const message = postgresMessage(fallback.body)
    const status = /sessão inválida/i.test(message) ? 401 : 403
    return { ok: false, status, error: message }
  }
  const business = fallback.data as { id?: unknown; slug?: unknown } | null
  const slug = typeof business?.slug === 'string' ? business.slug.trim().toLowerCase() : ''
  const businessId = typeof business?.id === 'string' ? business.id : ''
  if (slug !== WHATSAPP_TEST_SALON_SLUG || !businessId) {
    return { ok: false, status: 403, error: 'Este teste só existe no salão demo' }
  }
  return { ok: true, auth: { businessId, userId: '' } }
}

async function readInstanceState(config: WhatsappTestConfig, fetchImpl: FetchImpl) {
  const base = config.evolutionBaseUrl.replace(/\/$/, '')
  const instance = encodeURIComponent(config.evolutionInstance.trim())
  const response = await fetchImpl(`${base}/instance/connectionState/${instance}`, {
    headers: { apikey: config.evolutionApiKey },
  })
  const body = await response.text()
  if (!response.ok) return ''
  const parsed = JSON.parse(body) as { instance?: { state?: unknown }; state?: unknown }
  const raw = parsed.instance?.state ?? parsed.state
  return typeof raw === 'string' ? raw.trim().toLowerCase() : ''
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

async function record(
  deps: WhatsappTestDeps,
  fetchImpl: FetchImpl,
  token: string,
  row: WhatsappTestLog,
) {
  const saved = await rpc(deps.config, fetchImpl, 'app_whatsapp_teste_registrar', {
    p_token: token,
    p_notice_ref: row.noticeRef,
    p_notice_title: row.noticeTitle,
    p_message: row.message,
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

function stateLabel(state: string) {
  const value = state.trim().toLowerCase()
  if (value === 'open') return 'conectado'
  if (value === 'connecting' || value === 'qr' || value === 'qrcode' || value === 'close' || value === 'closed') {
    return 'aguardando leitura do QR'
  }
  return value || 'desconhecido'
}

function qrImage(payload: unknown) {
  if (!payload || typeof payload !== 'object') return ''
  const row = payload as { base64?: unknown; qrcode?: { base64?: unknown } }
  const raw = typeof row.base64 === 'string' ? row.base64 : typeof row.qrcode?.base64 === 'string' ? row.qrcode.base64 : ''
  if (!raw) return ''
  if (raw.startsWith('data:image/')) return raw
  return `data:image/png;base64,${raw}`
}

async function qrPage(deps: WhatsappTestDeps, fetchImpl: FetchImpl) {
  const config = deps.config
  const base = config.evolutionBaseUrl.replace(/\/$/, '')
  const instance = encodeURIComponent(config.evolutionInstance.trim())
  let state = 'desconhecido'
  let image = ''
  let problem = ''
  try {
    const [stateResponse, qrResponse] = await Promise.all([
      fetchImpl(`${base}/instance/connectionState/${instance}`, { headers: { apikey: config.evolutionApiKey } }),
      fetchImpl(`${base}/instance/connect/${instance}`, { headers: { apikey: config.evolutionApiKey } }),
    ])
    const stateBody = await stateResponse.text()
    const qrBody = await qrResponse.text()
    if (stateResponse.ok) {
      const parsed = JSON.parse(stateBody) as { instance?: { state?: unknown }; state?: unknown }
      const raw = parsed.instance?.state ?? parsed.state
      if (typeof raw === 'string') state = raw
    } else {
      problem = 'A Evolution API não devolveu o estado da instância.'
    }
    if (qrResponse.ok) image = qrImage(JSON.parse(qrBody))
  } catch {
    problem = 'A Evolution API local não respondeu.'
  }
  const label = stateLabel(state)
  const figure = image
    ? `<img alt="QR Code da instância ${escapeHtml(config.evolutionInstance)}" src="${image}">`
    : `<p>${escapeHtml(problem || 'O QR ainda não chegou. Esta página atualiza sozinha.')}</p>`
  const html = `<!doctype html>
<html lang="pt-BR">
<meta charset="utf-8">
<meta http-equiv="refresh" content="20">
<title>QR do teste studioevo</title>
<style>
  body { font-family: "Segoe UI", sans-serif; background: #F8F7F5; color: #101111; margin: 0; }
  main { max-width: 420px; margin: 32px auto; padding: 0 16px; }
  img { width: 280px; height: 280px; background: white; }
  small { color: #23484B; }
</style>
<main>
  <h1>Parear o teste</h1>
  <p>Instância <strong>${escapeHtml(config.evolutionInstance)}</strong></p>
  <p>Estado: <strong>${escapeHtml(state)}</strong> — ${escapeHtml(label)}</p>
  ${figure}
  <p>No celular de teste: WhatsApp, Aparelhos conectados, Conectar aparelho, e leia este QR.</p>
  <small>Esta página só existe em 127.0.0.1 e atualiza a cada 20 segundos.</small>
</main>
</html>`
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } })
}

export async function handleWhatsappTest(request: Request, deps: WhatsappTestDeps): Promise<Response> {
  const origin = request.headers.get('origin') ?? ''
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json({ ok: false, error: 'Origem não permitida' }, 403)
  if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204 }), origin)

  const url = new URL(request.url)
  const fetchImpl = deps.fetchImpl ?? ((input, init) => fetch(input, init))
  if (request.method === 'GET' && url.pathname === '/health') {
    return withCors(json({ ok: true, service: 'whatsapp-teste' }), origin)
  }
  if (request.method === 'GET' && url.pathname === '/qr') {
    return withCors(await qrPage(deps, fetchImpl), origin)
  }
  if (request.method !== 'POST' || url.pathname !== '/enviar') {
    return withCors(json({ ok: false, error: 'Não encontrado' }, 404), origin)
  }

  let payload: { token?: unknown; noticeRef?: unknown; noticeTitle?: unknown; message?: unknown }
  try {
    payload = await request.json()
  } catch {
    return withCors(json({ ok: false, error: 'Pedido inválido' }, 400), origin)
  }
  const token = typeof payload.token === 'string' ? payload.token.trim() : ''
  const noticeRef = typeof payload.noticeRef === 'string' ? payload.noticeRef.trim() : ''
  const noticeTitle = typeof payload.noticeTitle === 'string' ? payload.noticeTitle.trim() : ''
  const message = typeof payload.message === 'string' ? payload.message.trim() : ''
  if (token.length < 32) return withCors(json({ ok: false, error: 'Sessão inválida' }, 401), origin)
  if (!noticeRef || noticeRef.length > 200 || !noticeTitle || noticeTitle.length > 200) {
    return withCors(json({ ok: false, error: 'Aviso inválido' }, 400), origin)
  }

  const config = deps.config
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    return withCors(json({ ok: false, error: 'Servidor de teste sem Supabase' }, 500), origin)
  }

  let auth: AuthOk
  try {
    const allowed = await authorize(config, fetchImpl, token)
    if (!allowed.ok) return withCors(json({ ok: false, error: allowed.error }, allowed.status), origin)
    auth = allowed.auth
  } catch {
    return withCors(json({ ok: false, error: 'Não foi possível confirmar o salão demo' }, 502), origin)
  }

  let sendStatus: 'ok' | 'erro' = 'erro'
  let detail = ''
  try {
    const state = await readInstanceState(config, fetchImpl)
    if (state && state !== 'open') {
      detail = clip(`estado ${state}: aguardando leitura do QR`, 1000)
    } else {
      const outgoing = evolutionSendRequest(config, message)
      const sent = await fetchImpl(outgoing.url, { method: 'POST', headers: outgoing.headers, body: outgoing.body })
      const body = await sent.text()
      detail = evolutionDetail(sent.status, body, config.evolutionApiKey)
      sendStatus = sent.ok ? 'ok' : 'erro'
    }
  } catch (error) {
    detail = clip(error instanceof Error ? error.message : 'Falha ao chamar a Evolution API', 1000)
  }

  const row: WhatsappTestLog = {
    businessId: auth.businessId,
    userId: auth.userId,
    noticeRef,
    noticeTitle,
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

  if (sendStatus === 'ok') {
    return withCors(json({ ok: true, status: 'ok', logged }), origin)
  }
  const waiting = /connection closed|not connected|disconnected|aguardando|close/i.test(detail)
  const error = waiting
    ? 'A instância ainda espera o QR. Nada foi entregue.'
    : 'A Evolution API não aceitou o envio.'
  return withCors(json({ ok: false, error, status: 'erro', logged }), origin)
}
