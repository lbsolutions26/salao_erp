import { createRequire } from 'node:module'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { handleWhatsappTest, type WhatsappSendLog } from '../supabase/functions/whatsapp-teste/handler.ts'

const require = createRequire(import.meta.url)

function loadEnvFile(file: string) {
  if (!existsSync(file)) return
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const mark = trimmed.indexOf('=')
    if (mark < 1) continue
    const key = trimmed.slice(0, mark).trim()
    let value = trimmed.slice(mark + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (!process.env[key]) process.env[key] = value
  }
}

const root = resolve(import.meta.dirname, '..')
loadEnvFile(resolve(root, '.env'))
loadEnvFile(resolve(root, '.env.whatsapp.local'))

const port = Number(process.env.WHATSAPP_TEST_PORT || '8791')
const config = {
  evolutionBaseUrl: process.env.EVOLUTION_BASE_URL || '',
  evolutionInstance: process.env.EVOLUTION_INSTANCE || '',
  evolutionApiKey: process.env.EVOLUTION_API_KEY || '',
  supabaseUrl: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '',
}

type PgClient = {
  connect: () => Promise<void>
  query: (text: string, values?: unknown[]) => Promise<unknown>
  end: () => Promise<void>
}

async function openLog() {
  const databaseUrl = process.env.WHATSAPP_TEST_LOG_DATABASE_URL || ''
  const modulePath = process.env.EVOLUTION_PG_MODULE || ''
  if (!databaseUrl || !modulePath) return null
  const { Client } = require(modulePath) as { Client: new (opts: { connectionString: string }) => PgClient }
  const client = new Client({ connectionString: databaseUrl })
  await client.connect()
  await client.query('create schema if not exists studioevo')
  await client.query(`
    create table if not exists studioevo.whatsapp_test_log (
      id uuid primary key default gen_random_uuid(),
      created_at timestamptz not null default now(),
      business_id text not null default '',
      user_id text not null default '',
      notice_ref text not null,
      notice_title text not null,
      message text not null,
      status text not null,
      detail text not null default ''
    )
  `)
  return client
}

const logClient = await openLog().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error)
  console.error(`log local indisponível: ${message}`)
  return null
})

async function onLog(row: WhatsappSendLog) {
  if (!logClient) throw new Error('sem tabela local')
  await logClient.query(
    `insert into studioevo.whatsapp_test_log
      (business_id, user_id, notice_ref, notice_title, message, status, detail)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [row.businessId, row.userId, row.clientId, 'envio', row.message, row.status === 'enviada' ? 'ok' : 'erro', row.detail],
  )
}

function readBody(req: IncomingMessage) {
  return new Promise<Buffer>((resolveBody, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => resolveBody(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function headerRecord(req: IncomingMessage) {
  const headers = new Headers()
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers.set(key, value)
    else if (Array.isArray(value)) headers.set(key, value.join(', '))
  }
  return headers
}

const server = createServer(async (req, res) => {
  await serve(req, res)
})

async function serve(req: IncomingMessage, res: ServerResponse) {
  try {
    const host = req.headers.host || `127.0.0.1:${port}`
    const method = req.method || 'GET'
    const body = method === 'GET' || method === 'HEAD' ? undefined : await readBody(req)
    const request = new Request(`http://${host}${req.url || '/'}`, {
      method,
      headers: headerRecord(req),
      body: body && body.length ? body : undefined,
    })
    const response = await handleWhatsappTest(request, { config, onLog: logClient ? onLog : undefined })
    const bytes = Buffer.from(await response.arrayBuffer())
    const headers: Record<string, string> = {}
    response.headers.forEach((value, key) => {
      headers[key] = value
    })
    res.writeHead(response.status, headers)
    res.end(bytes)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'erro'
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ ok: false, error: message }))
  }
}

server.listen(port, '127.0.0.1', () => {
  const address = server.address()
  const bound = address && typeof address === 'object' ? `${address.address}:${address.port}` : String(address)
  console.log(`whatsapp ouvindo em http://${bound}`)
})
