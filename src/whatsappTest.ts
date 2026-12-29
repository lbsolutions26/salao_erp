import { DEMO_SALON_SLUG } from './trial'

// Servidor local do teste. A chave da Evolution API não entra no navegador.
export const WHATSAPP_TEST_SERVER = 'http://127.0.0.1:8791'

export function whatsappTestEnabled(slug: string | null | undefined) {
  return (slug ?? '').trim().toLowerCase() === DEMO_SALON_SLUG
}
