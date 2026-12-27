import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const KEY = 'frexa.supabase'

export type SupabaseConfig = { url: string; anonKey: string }

export function supabaseConfig(): SupabaseConfig | null {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
  if (url && anonKey) return { url, anonKey }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as Partial<SupabaseConfig> | null
    if (saved?.url?.trim() && saved?.anonKey?.trim()) return { url: saved.url.trim(), anonKey: saved.anonKey.trim() }
  } catch {
    return null
  }
  return null
}

export function saveSupabaseConfig(url: string, anonKey: string) {
  localStorage.setItem(KEY, JSON.stringify({ url: url.trim(), anonKey: anonKey.trim() }))
}

export function clearSupabaseConfig() {
  localStorage.removeItem(KEY)
}

const TOKEN_KEY = 'frexa.app.token'

export function readAppToken() {
  try {
    return localStorage.getItem(TOKEN_KEY)?.trim() || ''
  } catch {
    return ''
  }
}

export function writeAppToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token)
    else localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* o navegador pode bloquear o armazenamento */
  }
  client = null
}

let client: SupabaseClient | null = null

export function getSupabase() {
  const cfg = supabaseConfig()
  if (!cfg) return null
  if (!client) {
    const token = readAppToken()
    client = createClient(cfg.url, cfg.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: token ? { 'x-app-session': token } : {} },
    })
  }
  return client
}
