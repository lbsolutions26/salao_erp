import { getSupabase, readAppToken } from './supabase'
import { WHATSAPP_SERVER, WHATSAPP_UNAVAILABLE, type WhatsappMessage, type WhatsappTemplate } from './whatsapp'

function asList(value: unknown) {
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as unknown
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }
  return Array.isArray(value) ? value : []
}

function asRecord(value: unknown) {
  return value && typeof value === 'object' ? value as Record<string, unknown> : {}
}

export async function whatsappRpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const supabase = getSupabase()
  const token = readAppToken()
  if (!supabase || token.length < 32) throw new Error(WHATSAPP_UNAVAILABLE)
  const { data, error } = await supabase.rpc(fn, { p_token: token, ...args })
  if (error) {
    const message = error.message || ''
    if (/PGRST202|schema cache|does not exist|Could not find|não existe/i.test(message)) {
      throw new Error(WHATSAPP_UNAVAILABLE)
    }
    throw new Error(message.length > 180 ? WHATSAPP_UNAVAILABLE : message)
  }
  return data as T
}

export async function loadWhatsappTemplates() {
  const data = await whatsappRpc<unknown>('app_whatsapp_modelos')
  return asList(data).map((item) => {
    const row = asRecord(item)
    return {
      id: String(row.id ?? ''),
      name: String(row.name ?? ''),
      body: String(row.body ?? ''),
    }
  }).filter((item) => item.id)
}

export async function saveWhatsappTemplate(template: WhatsappTemplate) {
  await whatsappRpc('app_whatsapp_modelo_salvar', {
    p_id: template.id,
    p_name: template.name.trim(),
    p_body: template.body.trim(),
  })
}

export async function loadWhatsappMessages(clientId: string): Promise<WhatsappMessage[]> {
  const data = await whatsappRpc<unknown>('app_whatsapp_mensagens', { p_client_id: clientId })
  return asList(data).map((item) => {
    const row = asRecord(item)
    return {
      id: String(row.id ?? ''),
      direction: String(row.direction ?? 'out'),
      body: String(row.body ?? ''),
      status: String(row.status ?? ''),
      createdAt: String(row.created_at ?? ''),
    }
  }).filter((item) => item.id)
}

export async function whatsappServer<T extends Record<string, unknown>>(path: string, body: Record<string, unknown> = {}) {
  const token = readAppToken()
  if (token.length < 32) throw new Error(WHATSAPP_UNAVAILABLE)
  let response: Response
  try {
    response = await fetch(`${WHATSAPP_SERVER}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token, ...body }),
    })
  } catch {
    throw new Error(WHATSAPP_UNAVAILABLE)
  }
  let data: Record<string, unknown>
  try {
    data = asRecord(await response.json())
  } catch {
    throw new Error(WHATSAPP_UNAVAILABLE)
  }
  if (!response.ok || data.ok === false) {
    const message = typeof data.error === 'string' ? data.error : ''
    if (response.status >= 500 || !message) throw new Error(WHATSAPP_UNAVAILABLE)
    throw new Error(message)
  }
  return data as T
}
