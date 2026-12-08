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

let client: SupabaseClient | null = null

export function getSupabase() {
  const cfg = supabaseConfig()
  if (!cfg) return null
  if (!client) client = createClient(cfg.url, cfg.anonKey)
  return client
}
