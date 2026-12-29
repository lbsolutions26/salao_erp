// Entrada da Edge Function. Neste teste ela sobe só em 127.0.0.1,
// porque a Evolution API também está presa ao localhost.
import { handleWhatsappTest } from './handler.ts'

const port = Number(Deno.env.get('WHATSAPP_TEST_PORT') || '8791')

Deno.serve({ hostname: '127.0.0.1', port }, (request) =>
  handleWhatsappTest(request, {
    config: {
      evolutionBaseUrl: Deno.env.get('EVOLUTION_BASE_URL') || '',
      evolutionInstance: Deno.env.get('EVOLUTION_INSTANCE') || '',
      evolutionApiKey: Deno.env.get('EVOLUTION_API_KEY') || '',
      supabaseUrl: Deno.env.get('SUPABASE_URL') || '',
      supabaseAnonKey: Deno.env.get('SUPABASE_ANON_KEY') || '',
    },
  }),
)
