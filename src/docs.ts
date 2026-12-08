import type { DocFieldKind } from './types'

export const DOC_TOKENS = ['cliente', 'telefone', 'email', 'empresa', 'data', 'hora', 'servico', 'profissional'] as const

export const TOKEN_LABEL: Record<(typeof DOC_TOKENS)[number], string> = {
  cliente: 'Cliente',
  telefone: 'Telefone',
  email: 'E-mail',
  empresa: 'Empresa',
  data: 'Data',
  hora: 'Hora',
  servico: 'Serviço',
  profissional: 'Profissional',
}

export const FIELD_LABEL: Record<DocFieldKind, string> = {
  short: 'Texto curto',
  long: 'Texto longo',
  yesno: 'Sim ou não',
  date: 'Data',
}

export function applyDoc(body: string, vars: Record<string, string>) {
  return body.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_match, key: string) => vars[key.toLowerCase()] ?? '')
}

export function escapeHtml(value: string) {
  return value.replace(/[&<>"]/g, (char) => {
    if (char === '&') return '&amp;'
    if (char === '<') return '&lt;'
    if (char === '>') return '&gt;'
    return '&quot;'
  })
}
