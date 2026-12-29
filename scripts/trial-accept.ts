import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'

const EXISTING = '11111111-1111-4111-8111-111111111111'
let USER_A = ''
let USER_B = ''
let USER_TEAM = ''
const USER_NONE = '55555555-5555-4555-8555-555555555555'
let USER_DAY = ''
const USER_LAB = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const TEST_PASSWORD = 'SenhaTeste#2026'

const results: string[] = []

function pass(name: string) {
  results.push(`ok  ${name}`)
  console.log(`ok  ${name}`)
}

function fail(name: string, detail: string): never {
  results.push(`FAIL ${name}: ${detail}`)
  throw new Error(`${name}: ${detail}`)
}

function assert(cond: unknown, name: string, detail = 'condição falsa'): asserts cond {
  if (!cond) fail(name, detail)
}

type Row = Record<string, unknown>

function asDoc(value: unknown) {
  if (typeof value === 'string') return JSON.parse(value) as Record<string, unknown>
  if (!value || typeof value !== 'object') return {}
  return value as Record<string, unknown>
}

async function main() {
  const db = new PGlite({ extensions: { pgcrypto } })
  await db.exec('create extension if not exists pgcrypto')
  const query = async (sql: string) => (await db.query(sql)).rows as Row[]
  const one = async (sql: string) => (await query(sql))[0]

  async function rollback() {
    try {
      await db.exec('rollback')
    } catch {
      /* a transação já pode ter sido desfeita */
    }
  }

  async function asRole(role: 'authenticated' | 'anon' | null, uid: string | null, fn: () => Promise<void>) {
    await db.exec('begin')
    try {
      if (uid) await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', true)`)
      if (role) await db.exec(`set local role ${role}`)
      await fn()
      await db.exec('commit')
    } catch (error) {
      await rollback()
      throw error
    }
  }

  async function expectFail(name: string, role: 'authenticated' | 'anon' | null, uid: string | null, sql: string, pattern: RegExp) {
    await db.exec('begin')
    try {
      if (uid) await db.exec(`select set_config('request.jwt.claim.sub', '${uid}', true)`)
      if (role) await db.exec(`set local role ${role}`)
      await db.exec(sql)
      await rollback()
      fail(name, `não recusou: ${sql}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (message.startsWith(`${name}:`)) throw error
      await rollback()
      if (!pattern.test(message)) fail(name, message)
    }
  }

  function sqlFile(name: string) {
    const text = readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8')
    return text.replace(/^create extension if not exists pgcrypto;\r?\n/m, '')
  }

  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema if not exists auth;
    create table auth.users (
      id uuid primary key,
      email text,
      raw_user_meta_data jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now()
    );
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    create schema if not exists storage;
    create table storage.buckets (
      id text primary key,
      name text,
      public boolean default false,
      file_size_limit bigint,
      allowed_mime_types text[]
    );
    create table storage.objects (
      id uuid primary key default gen_random_uuid(),
      bucket_id text,
      name text,
      owner uuid,
      created_at timestamptz default now(),
      updated_at timestamptz default now(),
      metadata jsonb
    );
    alter table storage.objects enable row level security;
    alter table storage.buckets enable row level security;
    grant usage on schema storage to anon, authenticated;
    grant usage on schema public to anon, authenticated;
    grant select on storage.buckets to anon, authenticated;
    grant select, insert, update, delete on storage.objects to authenticated;
  `)

  for (const file of ['20261207180000_init.sql', '20261208140000_invites.sql', '20261208160000_business_logo.sql', '20261208170000_media.sql']) {
    await db.exec(sqlFile(file))
  }

  await db.exec(`
    insert into auth.users (id, email, raw_user_meta_data)
    values ('${EXISTING}', 'antigo@salao.test', '{"name":"Dono Antigo"}'::jsonb);
  `)
  const existingBiz = String((await one(`select business_id from public.members where user_id = '${EXISTING}'`)).business_id)
  await db.exec(`
    update public.businesses set name = 'Salao Existente', city = 'Campinas' where id = '${existingBiz}';
    insert into public.clients (business_id, id, name, phone, created_at)
    values ('${existingBiz}', 'cli-antigo', 'Cliente Antigo', '11911110000', '2026-12-01');
  `)

  await db.exec(sqlFile('20261223180000_trial_30_dias.sql'))
  await db.exec(sqlFile('20261227200000_acesso_tabela.sql'))
  await db.exec(sqlFile('20261228190000_monitor_convites.sql'))
  await db.exec(sqlFile('20261229180000_monitor_gerar_codigo.sql'))
  await db.exec(sqlFile('20261229210000_whatsapp_fase1.sql'))

  const existing = await one(`select status, slug, city, founder, monthly_price_cents from public.businesses where id = '${existingBiz}'`)
  assert(existing.status === 'active', '8 status', String(existing.status))
  assert(existing.slug === 'salao-existente', '8 slug', String(existing.slug))
  assert(existing.founder === false && existing.monthly_price_cents == null, '8 sem preço fundador', JSON.stringify(existing))
  assert((await one(`select name from public.clients where business_id = '${existingBiz}'`)).name === 'Cliente Antigo', '8 dados')
  await asRole('authenticated', EXISTING, async () => {
    await db.exec(`update public.businesses set city = 'Campinas' where id = '${existingBiz}'`)
    for (let n = 1; n <= 11; n += 1) {
      await db.exec(`
        insert into public.staff (business_id, id, name, bookable)
        values ('${existingBiz}', 'ex-${n}', 'Profissional existente ${n}', true)
      `)
    }
  })
  assert(Number((await one(`select count(*)::int as n from public.staff where business_id = '${existingBiz}'`)).n) === 11, '8 onze profissionais no active')
  pass('8 salão existente continua active, com slug, dados e sem teto de teste')

  async function invite(name: string, whatsapp: string) {
    const row = await one(`select public.lab_create_trial_invite('${name}', '${whatsapp}', 14, 'Musa') as code`)
    return String(row.code)
  }

  const codeA = await invite('Salao A', '5511988880001')
  const codeB = await invite('Salao B', '5511988880002')
  assert(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(codeA) && codeA !== codeB, '1 formato', `${codeA} ${codeB}`)

  async function signup(email: string, code: string) {
    const safeCode = code.replace(/'/g, "''")
    const row = await one(`select public.app_register('${email}', '${TEST_PASSWORD}', '${email}', '${safeCode}') as doc`)
    return String(asDoc(row.doc).user_id)
  }

  async function signupRefused(email: string, code: string) {
    try {
      await signup(email, code)
      fail('recusa cadastro', `${email} criou conta`)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      if (message.startsWith('recusa cadastro:')) throw error
    }
  }

  USER_A = await signup('a@salao.test', codeA)
  USER_B = await signup('b@salao.test', codeB)
  const bizA = String((await one(`select business_id from public.members where user_id = '${USER_A}'`)).business_id)
  const bizB = String((await one(`select business_id from public.members where user_id = '${USER_B}'`)).business_id)
  const trialA = await one(`select status, trial_ends_at = trial_started_at + interval '30 days' as span, contact_whatsapp, founder, monthly_price_cents, (timezone('America/Sao_Paulo', trial_ends_at))::date = (timezone('America/Sao_Paulo', trial_started_at))::date + 30 as sao_paulo from public.businesses where id = '${bizA}'`)
  assert(trialA.status === 'trial' && trialA.span === true && trialA.sao_paulo === true, '1 prazo', JSON.stringify(trialA))
  assert(trialA.founder === true && Number(trialA.monthly_price_cents) === 4900, '1 fundador 4900', JSON.stringify(trialA))
  assert(trialA.contact_whatsapp === '5511988880001', '1 whatsapp do prospecto')
  const used = await one(`select used_at is not null as used, used_by_business_id from public.trial_invites where code = '${codeA}'`)
  assert(used.used === true && String(used.used_by_business_id) === bizA, '1 código consumido')

  const missing = String((await one(`select public.check_trial_code('') as msg`)).msg)
  const unknown = String((await one(`select public.check_trial_code('ZZZZ-ZZZZ') as msg`)).msg)
  const again = String((await one(`select public.check_trial_code('${codeA}') as msg`)).msg)
  assert(missing.includes('código de convite'), '1 sem código', missing)
  assert(unknown.includes('não existe'), '1 inexistente', unknown)
  assert(again.includes('já foi usado'), '1 reutilizado', again)

  const expiredCode = await invite('Codigo Vencido', '5511900000000')
  await db.exec(`update public.trial_invites set expires_at = now() - interval '1 day' where code = '${expiredCode}'`)
  const expiredMsg = String((await one(`select public.check_trial_code('${expiredCode}') as msg`)).msg)
  assert(expiredMsg.includes('venceu'), '1 vencido', expiredMsg)
  const beforeBad = Number((await one('select count(*)::int as n from public.businesses')).n)
  await signupRefused('ruim@salao.test', 'NOPE-0000')
  await signupRefused('velho@salao.test', expiredCode)
  await signupRefused('outro@salao.test', codeA)
  await signupRefused('sem@salao.test', '')
  const afterBad = Number((await one('select count(*)::int as n from public.businesses')).n)
  assert(beforeBad === afterBad, '1 e 2 recusas não criam salão', `${beforeBad} -> ${afterBad}`)
  assert(Number((await one(`select count(*)::int as n from public.app_users where email in ('ruim@salao.test', 'velho@salao.test', 'outro@salao.test', 'sem@salao.test')`)).n) === 0, '2 contas sem salão')
  pass('1 código válido, reutilizado, vencido e inexistente')

  await asRole('authenticated', USER_A, async () => {
    await db.exec(`select public.create_invite('equipe@salao.test', 'employee')`)
  })
  const teamCode = await invite('Nao Deve Virar Salao', '5511977770000')
  USER_TEAM = await signup('equipe@salao.test', teamCode)
  const team = await one(`select business_id, role from public.members where user_id = '${USER_TEAM}'`)
  assert(String(team.business_id) === bizA && team.role === 'employee', '2 equipe', JSON.stringify(team))
  assert((await one(`select used_at is null as open from public.trial_invites where code = '${teamCode}'`)).open === true, '2 código de teste intacto')
  pass('2 sem código não cria salão; convite de equipe entra no salão certo')

  async function furnish(uid: string, biz: string, slug: string, service: string, staffName: string, email: string, phone: string) {
    await asRole('authenticated', uid, async () => {
      await db.exec(`
        update public.businesses
        set name = '${slug}', city = '${slug}', slug = '${slug}', phone = '1130000000'
        where id = '${biz}';
        insert into public.services (business_id, id, name, minutes, price)
        values ('${biz}', 'srv', '${service}', 60, 80);
        insert into public.staff (business_id, id, name, email, phone, bookable, work_start, work_end)
        values ('${biz}', 'stf', '${staffName}', '${email}', '${phone}', true, '09:00', '18:00');
        insert into public.products (business_id, id, name) values ('${biz}', 'prd', 'Produto ${slug}');
        insert into public.sales (business_id, id, client_name, total) values ('${biz}', 'sale', 'Venda ${slug}', 80);
        insert into public.templates (business_id, id, name) values ('${biz}', 'tpl', 'Modelo ${slug}');
        insert into public.documents (business_id, id, template_name) values ('${biz}', 'doc', 'Doc ${slug}');
        insert into public.outreach (business_id, id, client_id, kind, ref) values ('${biz}', 'out', 'cli', 'note', '${slug}');
        insert into public.waitlist (business_id, id, client_name) values ('${biz}', 'wait', 'Fila ${slug}');
        insert into public.gift_cards (business_id, id, code) values ('${biz}', 'gift', 'VALE-${slug}');
        insert into public.media (business_id, id, owner_kind, owner_id, kind, name)
        values ('${biz}', 'mid', 'client', 'cli', 'image', 'Foto ${slug}');
        insert into storage.objects (bucket_id, name) values ('salon-media', '${biz}/foto.jpg');
      `)
    })
  }

  await furnish(USER_A, bizA, 'salao-a', 'Corte exclusivo A', 'Profissional A', 'segredo-a@salao.test', '11900001111')
  await furnish(USER_B, bizB, 'salao-b', 'Corte exclusivo B', 'Profissional B', 'segredo-b@salao.test', '11900002222')
  await asRole('authenticated', USER_A, async () => {
    await db.exec(`insert into public.staff_prices (business_id, staff_id, service_id, price) values ('${bizA}', 'stf', 'srv', 90)`)
  })

  const tables = ['services', 'staff', 'staff_prices', 'products', 'clients', 'appointments', 'sales', 'templates', 'documents', 'outreach', 'waitlist', 'gift_cards', 'media']
  await asRole('authenticated', USER_A, async () => {
    for (const table of tables) {
      const seen = Number((await one(`select count(*)::int as n from public.${table} where business_id = '${bizB}'`)).n)
      assert(seen === 0, `3 leitura ${table}`, String(seen))
    }
    const members = Number((await one(`select count(*)::int as n from public.members where business_id = '${bizB}'`)).n)
    const invites = Number((await one(`select count(*)::int as n from public.invites where business_id = '${bizB}'`)).n)
    const settings = Number((await one(`select count(*)::int as n from public.salon_settings where business_id = '${bizB}'`)).n)
    const business = Number((await one(`select count(*)::int as n from public.businesses where id = '${bizB}'`)).n)
    const files = Number((await one(`select count(*)::int as n from storage.objects where name like '${bizB}/%'`)).n)
    assert(members === 0 && invites === 0 && settings === 0 && business === 0 && files === 0, '3 leitura cruzada', `${members} ${invites} ${settings} ${business} ${files}`)
  })

  const writes = [
    `insert into public.services (business_id, id, name) values ('${bizB}', 'hack', 'Hack')`,
    `insert into public.staff (business_id, id, name) values ('${bizB}', 'hack', 'Hack')`,
    `insert into public.staff_prices (business_id, staff_id, service_id, price) values ('${bizB}', 'stf', 'srv', 1)`,
    `insert into public.products (business_id, id, name) values ('${bizB}', 'hack', 'Hack')`,
    `insert into public.clients (business_id, id, name) values ('${bizB}', 'hack', 'Hack')`,
    `insert into public.appointments (business_id, id, staff_id, service_id, date, start) values ('${bizB}', 'hack', 'stf', 'srv', '2026-12-24', '10:00')`,
    `insert into public.sales (business_id, id, client_name) values ('${bizB}', 'hack', 'Hack')`,
    `insert into public.templates (business_id, id, name) values ('${bizB}', 'hack', 'Hack')`,
    `insert into public.documents (business_id, id) values ('${bizB}', 'hack')`,
    `insert into public.outreach (business_id, id, client_id, kind, ref) values ('${bizB}', 'hack', 'x', 'y', 'z')`,
    `insert into public.waitlist (business_id, id, client_name) values ('${bizB}', 'hack', 'Hack')`,
    `insert into public.gift_cards (business_id, id, code) values ('${bizB}', 'hack', 'HACK')`,
    `insert into public.media (business_id, id, owner_kind, owner_id, kind) values ('${bizB}', 'hack', 'client', 'x', 'image')`,
    `insert into storage.objects (bucket_id, name) values ('salon-media', '${bizB}/invasao.jpg')`,
    `insert into public.members (user_id, business_id, role, email) values ('${USER_NONE}', '${bizB}', 'owner', 'sem@salao.test')`,
  ]
  for (const sql of writes) {
    await expectFail('3 escrita cruzada', 'authenticated', USER_A, sql, /row-level security|permission denied|violates/)
  }
  await asRole('authenticated', USER_NONE, async () => {
    await db.exec('select 1')
  })
  await expectFail('3 órfão não entra no salão', 'authenticated', USER_NONE, `insert into public.members (user_id, business_id, role, email) values ('${USER_NONE}', '${bizA}', 'owner', 'sem@salao.test')`, /row-level security|permission denied|foreign key|violates/)
  await expectFail('3 anônimo não lê usuarios', 'anon', null, 'select email, password_hash from public.app_users', /permission denied/)
  await expectFail('login senha errada', 'anon', null, `select public.app_login('a@salao.test', 'senha-errada')`, /incorretos/)
  await expectFail('3 anônimo não lê businesses', 'anon', null, 'select * from public.businesses', /permission denied/)
  await expectFail('3 anônimo não lê staff', 'anon', null, 'select email, phone from public.staff', /permission denied/)
  await expectFail('3 anônimo não lê convites de teste', 'anon', null, 'select * from public.trial_invites', /permission denied/)
  const tokenA = String(asDoc((await one(`select public.app_login('a@salao.test', '${TEST_PASSWORD}') as doc`)).doc).token)
  const tokenB = String(asDoc((await one(`select public.app_login('b@salao.test', '${TEST_PASSWORD}') as doc`)).doc).token)
  await asRole('anon', null, async () => {
    const seen = JSON.stringify((await one(`select public.app_select('${tokenA}', 'services') as rows`)).rows)
    assert(seen.includes('Corte exclusivo A') && !seen.includes('Corte exclusivo B'), '3 sessão lê só A', seen)
    await db.exec(`select public.app_sync('${tokenA}', 'clients', '[{"id":"hack-sessao","name":"Hack Sessao","business_id":"${bizB}"}]'::jsonb)`)
  })
  assert(String((await one(`select business_id from public.clients where id = 'hack-sessao'`)).business_id) === bizA, '3 sync ignora o salão do payload')
  assert(Number((await one(`select count(*)::int as n from public.clients where business_id = '${bizB}' and id = 'hack-sessao'`)).n) === 0, '3 sync não grava em B')
  await db.exec(`delete from public.clients where id = 'hack-sessao'`)
  pass('3 A não lê nem escreve B, logado e deslogado')

  await asRole('anon', null, async () => {
    const pubA = await one(`select public.public_salon('salao-a') as doc`)
    const pubB = await one(`select public.public_salon('salao-b') as doc`)
    const textA = JSON.stringify(pubA.doc)
    const textB = JSON.stringify(pubB.doc)
    assert(textA.includes('Corte exclusivo A') && textA.includes('Profissional A') && textA.includes('salao-a'), '4 página A', textA)
    assert(!textA.includes('Corte exclusivo B') && !textA.includes('segredo-a') && !textA.includes('11900001111') && !textA.includes('1130000000'), '4 vazamento A', textA)
    assert(textB.includes('Corte exclusivo B') && !textB.includes('Corte exclusivo A') && !textB.includes('segredo-b'), '4 página B', textB)
    assert((await one(`select public.public_salon('') as doc`)).doc === null, '4 sem slug')
    assert((await one(`select public.public_salon('nao-existe') as doc`)).doc === null, '4 slug ausente')
  })
  let bookedA = ''
  let bookedB = ''
  await asRole('anon', null, async () => {
    bookedA = String((await one(`select public.book_public('salao-a', 'srv', 'stf', '2026-12-24', '09:00', 'Cliente A', '11911110001', 'cli-a@salao.test') as id`)).id)
    bookedB = String((await one(`select public.book_public('salao-b', 'srv', 'stf', '2026-12-24', '15:00', 'Cliente B', '11911110002', 'cli-b@salao.test') as id`)).id)
  })
  assert(String((await one(`select business_id from public.appointments where id = '${bookedA}'`)).business_id) === bizA, '4 agenda A')
  assert(String((await one(`select business_id from public.appointments where id = '${bookedB}'`)).business_id) === bizB, '4 agenda B')
  await asRole('anon', null, async () => {
    const slotsA = await query(`select start from public.busy_slots('salao-a')`)
    const slotsB = await query(`select start from public.busy_slots('salao-b')`)
    const empty = await query(`select start from public.busy_slots('')`)
    assert(slotsA.some((row) => row.start === '09:00') && !slotsA.some((row) => row.start === '15:00'), '4 ocupados A', JSON.stringify(slotsA))
    assert(slotsB.some((row) => row.start === '15:00') && !slotsB.some((row) => row.start === '09:00'), '4 ocupados B', JSON.stringify(slotsB))
    assert(empty.length === 0, '4 sem slug não lista horário')
  })
  await expectFail('4 sem slug não agenda', 'anon', null, `select public.book_public('', 'srv', 'stf', '2026-12-24', '11:00', 'Ninguem', '11900000000', '')`, /Peça o link do salão/)
  pass('4 página e agendamento públicos ficam no salão do slug')

  await asRole('authenticated', USER_A, async () => {
    for (let n = 2; n <= 10; n += 1) {
      await db.exec(`insert into public.staff (business_id, id, name) values ('${bizA}', 'cap-${n}', 'Profissional ${n}')`)
    }
  })
  assert(Number((await one(`select count(*)::int as n from public.staff where business_id = '${bizA}'`)).n) === 10, '7 chegou a 10')
  await expectFail('7 11º profissional', 'authenticated', USER_A, `insert into public.staff (business_id, id, name) values ('${bizA}', 'cap-11', 'Profissional 11')`, /10 profissionais/)
  assert(Number((await one(`select count(*)::int as n from public.staff where business_id = '${existingBiz}'`)).n) === 11, '7 active intacto')
  pass('7 teto de 10 no teste e sem teto no active')

  await db.exec(`
    alter table public.businesses disable trigger guard_business_update;
    update public.businesses
    set trial_ends_at = now() - interval '1 day'
    where id = '${bizB}';
    alter table public.businesses enable trigger guard_business_update;
  `)
  assert((await one(`select status from public.businesses where id = '${bizB}'`)).status === 'trial', '5 status gravado continua trial')
  await asRole('authenticated', USER_B, async () => {
    for (const table of ['clients', 'appointments', 'sales', 'services', 'staff', 'products', 'media', 'templates', 'documents', 'waitlist', 'gift_cards']) {
      const seen = Number((await one(`select count(*)::int as n from public.${table} where business_id = '${bizB}'`)).n)
      assert(seen > 0, `5 leitura ${table}`, String(seen))
    }
    const file = Number((await one(`select count(*)::int as n from storage.objects where name = '${bizB}/foto.jpg'`)).n)
    assert(file === 1, '5 lê a mídia')
    const city = String((await one(`select city from public.businesses where id = '${bizB}'`)).city)
    assert(city === 'salao-b', '5 lê o salão', city)
  })
  const expiredWrites = [
    `insert into public.clients (business_id, id, name) values ('${bizB}', 'novo', 'Novo')`,
    `update public.clients set name = 'Trocado' where business_id = '${bizB}' and id = (select id from public.clients where business_id = '${bizB}' limit 1)`,
    `delete from public.products where business_id = '${bizB}'`,
    `insert into public.services (business_id, id, name) values ('${bizB}', 'novo', 'Novo')`,
    `insert into public.appointments (business_id, id, staff_id, service_id, date, start) values ('${bizB}', 'novo', 'stf', 'srv', '2026-12-30', '10:00')`,
    `insert into storage.objects (bucket_id, name) values ('salon-media', '${bizB}/nova.jpg')`,
    `update public.businesses set city = 'Hack' where id = '${bizB}'`,
    `select public.create_invite('mais@salao.test', 'employee')`,
  ]
  for (const sql of expiredWrites) {
    if (sql.startsWith('update') || sql.startsWith('delete')) {
      await asRole('authenticated', USER_B, async () => {
        await db.exec(sql)
      })
    } else {
      await expectFail('5 escrita vencida', 'authenticated', USER_B, sql, /teste terminou|row-level security|permission denied|não está aceitando/)
    }
  }
  assert((await one(`select name from public.clients where business_id = '${bizB}' and name = 'Cliente B'`)).name === 'Cliente B', '5 update não grava')
  assert(Number((await one(`select count(*)::int as n from public.products where business_id = '${bizB}'`)).n) === 1, '5 delete não apaga')
  assert((await one(`select city from public.businesses where id = '${bizB}'`)).city === 'salao-b', '5 cidade intacta')
  assert((await one(`select public.public_salon('salao-b') as doc`)).doc === null, '5 página fechada')
  await asRole('anon', null, async () => {
    assert((await query(`select start from public.busy_slots('salao-b')`)).length === 0, '5 ocupados fechados')
  })
  await expectFail('5 agendamento público', 'anon', null, `select public.book_public('salao-b', 'srv', 'stf', '2026-12-30', '11:00', 'Tarde', '11933330000', '')`, /não está aceitando/)
  await expectFail('5 sessão não grava vencido', 'anon', null, `select public.app_sync('${tokenB}', 'clients', '[{"id":"novo-sessao","name":"Nao"}]'::jsonb)`, /teste terminou/)
  await asRole('anon', null, async () => {
    const still = JSON.stringify((await one(`select public.app_select('${tokenB}', 'clients') as rows`)).rows)
    assert(still.includes('Cliente B'), '5 sessão ainda lê', still)
  })
  pass('5 teste vencido lê e não escreve; página pública recusa')

  const clientsBefore = Number((await one(`select count(*)::int as n from public.clients where business_id = '${bizB}'`)).n)
  const apptsBefore = Number((await one(`select count(*)::int as n from public.appointments where business_id = '${bizB}'`)).n)
  await db.exec(`select public.lab_activate_salon('${bizB}', now() + interval '30 days', 'Mensal R$ 99', 'Musa')`)
  const activated = await one(`select status, paid_until > now() as paid from public.businesses where id = '${bizB}'`)
  assert(activated.status === 'active' && activated.paid === true, '6 status', JSON.stringify(activated))
  const audit = await one(`select activated_by, plan_label, previous_status, monthly_price_cents, founder from public.trial_activations where business_id = '${bizB}'`)
  assert(audit.activated_by === 'Musa' && audit.plan_label === 'Mensal R$ 99' && audit.previous_status === 'trial', '6 auditoria', JSON.stringify(audit))
  assert(Number(audit.monthly_price_cents) === 9900 && audit.founder === false, '6 preço de R$ 99', JSON.stringify(audit))
  const priceB = await one(`select monthly_price_cents, founder from public.businesses where id = '${bizB}'`)
  assert(Number(priceB.monthly_price_cents) === 9900 && priceB.founder === false, '6 salão a R$ 99', JSON.stringify(priceB))
  const rosterB = await one(`select monthly_price_cents, founder, converted from public.lab_trial_roster('Musa') where business_id = '${bizB}'`)
  assert(Number(rosterB.monthly_price_cents) === 9900 && rosterB.founder === false && rosterB.converted === true, '6 lista mostra o preço', JSON.stringify(rosterB))
  assert(Number((await one(`select count(*)::int as n from public.clients where business_id = '${bizB}'`)).n) === clientsBefore, '6 clientes')
  assert(Number((await one(`select count(*)::int as n from public.appointments where business_id = '${bizB}'`)).n) === apptsBefore, '6 agenda')
  await asRole('authenticated', USER_B, async () => {
    await db.exec(`insert into public.clients (business_id, id, name) values ('${bizB}', 'depois', 'Depois do Pix')`)
  })
  assert((await one(`select name from public.clients where id = 'depois'`)).name === 'Depois do Pix', '6 voltou a escrever')
  await expectFail('6 update direto do plano', null, null, `update public.businesses set paid_until = now() + interval '1 year' where id = '${bizB}'`, /Não altere o plano/)
  await expectFail('6 update direto do preço', null, null, `update public.businesses set monthly_price_cents = 100 where id = '${bizB}'`, /Não altere o plano/)
  await expectFail('49 sem fundador', null, null, `select public.lab_activate_salon('${bizB}', now() + interval '60 days', 'Mensal R$ 59', 'Musa', 4900, false)`, /cliente fundador/)
  pass('6 ativação auditável restaura a escrita e mantém os dados')

  const batch = [
    'Estúdio ILLUMINA',
    'Studio Bella Cris',
    'Autêntica Fashion & Beauty',
    'Bruna Oliveira | Estética Facial',
    'Dra. Tassiane Durgante',
  ]
  let founderBiz = ''
  for (let i = 0; i < batch.length; i += 1) {
    const name = batch[i].replace(/'/g, "''")
    const code = await invite(name, `551195555000${i + 1}`)
    const founderId = await signup(`fundador${i + 1}@salao.test`, code)
    const biz = String((await one(`select business_id from public.members where user_id = '${founderId}'`)).business_id)
    if (!founderBiz) founderBiz = biz
    await db.exec(`select public.lab_activate_salon('${biz}', now() + interval '30 days', 'Mensal R$ 99', 'Musa', 9900, true)`)
    const saved = await one(`select status, monthly_price_cents, founder from public.businesses where id = '${biz}'`)
    assert(saved.status === 'active' && Number(saved.monthly_price_cents) === 4900 && saved.founder === true, `fundador ${batch[i]}`, JSON.stringify(saved))
    const founderAudit = await one(`select plan_label, monthly_price_cents, founder, previous_founder from public.trial_activations where business_id = '${biz}'`)
    assert(
      founderAudit.plan_label === 'Fundador R$ 49' && Number(founderAudit.monthly_price_cents) === 4900 && founderAudit.founder === true && founderAudit.previous_founder === true,
      `auditoria ${batch[i]}`,
      JSON.stringify(founderAudit),
    )
    const listed = await one(`select monthly_price_cents, founder from public.lab_trial_roster('Musa') where business_id = '${biz}'`)
    assert(Number(listed.monthly_price_cents) === 4900 && listed.founder === true, `lista ${batch[i]}`, JSON.stringify(listed))
  }
  await expectFail('marca direta', null, null, `update public.businesses set founder = false where id = '${founderBiz}'`, /Não altere o plano/)
  pass('preço fundador dos 5 do primeiro lote fica em 4900')

  const dayCode = await invite('Salao Dia 25', '5511966660000')
  USER_DAY = await signup('dia25@salao.test', dayCode)
  const bizDay = String((await one(`select business_id from public.members where user_id = '${USER_DAY}'`)).business_id)
  await db.exec(`
    alter table public.businesses disable trigger guard_business_update;
    update public.businesses set
      trial_started_at = (((timezone('America/Sao_Paulo', now()))::date - 24)::timestamp + time '12:00') at time zone 'America/Sao_Paulo',
      trial_ends_at = now() + interval '6 days',
      name = 'Salao Dia 25'
    where id = '${bizDay}';
    alter table public.businesses enable trigger guard_business_update;
  `)
  const notice = await one(`select trial_day, notice from public.lab_trial_roster('Musa') where business_id = '${bizDay}'`)
  assert(Number(notice.trial_day) === 25 && String(notice.notice).includes('Dia 25'), 'lista dia 25', JSON.stringify(notice))
  await db.exec(`insert into public.lab_operators (email) values ('lab@evolua.test')`)
  await db.exec(`insert into auth.users (id, email) values ('${USER_LAB}', 'lab@evolua.test')`)
  await asRole('authenticated', USER_LAB, async () => {
    const rows = await query(`select salon_name from public.lab_trial_roster('')`)
    assert(rows.some((row) => row.salon_name === 'Salao Dia 25'), 'lista da conta lab', JSON.stringify(rows))
  })
  await expectFail('lista sem permissão', 'anon', null, `select public.app_lab_roster('${tokenA}')`, /Sem permissão/)
  pass('lista interna mostra o dia 25 e só abre para a Evolua Lab')

  await db.exec(`select set_config('search_path', 'public, extensions', false)`)
  await db.exec(`
    insert into public.app_users (email, password_hash, name, role)
    values
      ('evolualab.gestao@gmail.com', crypt('${TEST_PASSWORD}', gen_salt('bf', 10)), 'Administração', 'operador'),
      ('outro@evolua.test', crypt('${TEST_PASSWORD}', gen_salt('bf', 10)), 'Outro', 'operador');
  `)
  const tokenOps = String(asDoc((await one(`select public.app_login('evolualab.gestao@gmail.com', '${TEST_PASSWORD}') as doc`)).doc).token)
  const tokenOther = String(asDoc((await one(`select public.app_login('outro@evolua.test', '${TEST_PASSWORD}') as doc`)).doc).token)
  await expectFail('monitor sessão curta', 'anon', null, `select public.app_monitor_pilot('curto')`, /Sessão inválida/)
  await expectFail('monitor salão', 'anon', null, `select public.app_monitor_pilot('${tokenA}')`, /Sem permissão/)
  await expectFail('monitor outra conta', 'anon', null, `select public.app_monitor_pilot('${tokenOther}')`, /Sem permissão/)
  await expectFail('monitor leitura direta', 'anon', null, 'select * from public.trial_invites', /permission denied/)
  const policyCount = Number((await one(`
    select count(*)::int as n
    from pg_policy as policy
    join pg_class as relation on relation.oid = policy.polrelid
    join pg_namespace as namespace on namespace.oid = relation.relnamespace
    where namespace.nspname = 'public' and relation.relname = 'trial_invites'
  `)).n)
  assert(policyCount === 0, 'monitor sem policy', String(policyCount))
  const monitor = asDoc((await one(`select public.app_monitor_pilot('${tokenOps}') as doc`)).doc)
  const invites = monitor.invites as Array<Record<string, unknown>>
  const trials = monitor.trials as Array<Record<string, unknown>>
  const accounts = monitor.accounts as Array<Record<string, unknown>>
  const businesses = monitor.businesses as Array<Record<string, unknown>>
  assert(Array.isArray(invites) && invites.length > 0, 'monitor convites', JSON.stringify(invites))
  const usedInvite = invites.find((row) => row.code === codeA)
  assert(usedInvite?.status === 'usado' && usedInvite.business_name === 'salao-a', 'monitor código usado', JSON.stringify(usedInvite))
  assert(invites.some((row) => row.status === 'não usado' && !row.used_at), 'monitor código livre', JSON.stringify(invites))
  const dayRow = trials.find((row) => row.business_name === 'Salao Dia 25')
  assert(dayRow?.urgent === true && dayRow.owner_email === 'dia25@salao.test' && String(dayRow.notice).includes('Dia 25'), 'monitor dia 25', JSON.stringify(dayRow))
  const fresh = trials.find((row) => row.owner_email === 'a@salao.test')
  assert(fresh?.urgent === false && Number(fresh?.days_remaining) >= 29 && fresh?.founder === true, 'monitor teste longo', JSON.stringify(fresh))
  assert(accounts.some((row) => row.email === 'a@salao.test' && row.created_at), 'monitor conta recente', JSON.stringify(accounts))
  assert(businesses.some((row) => row.created_at), 'monitor salão recente', JSON.stringify(businesses))
  const definer = await one(`select prosecdef from pg_proc where proname = 'app_monitor_pilot'`)
  assert(definer.prosecdef === true, 'monitor security definer')
  pass('painel do administrador só abre para evolualab.gestao@gmail.com')

  await db.exec(`
    create temp table invite_before as
    select code, used_at, prospect_name, expires_at, used_by_business_id, created_by
    from public.trial_invites;
    create temp table biz_before as
    select id, name, status, founder, monthly_price_cents, trial_ends_at, slug
    from public.businesses;
  `)
  const invitesBefore = Number((await one('select count(*)::int as n from invite_before')).n)
  const bizBefore = Number((await one('select count(*)::int as n from biz_before')).n)
  const codeNew = String((await one(`
    select public.app_monitor_create_invite(
      '${tokenOps}',
      'Cliente Novo',
      (timezone('America/Sao_Paulo', now()))::date + 14
    ) as code
  `)).code)
  const codeToday = String((await one(`
    select public.app_monitor_create_invite(
      '${tokenOps}',
      'Cliente Hoje',
      (timezone('America/Sao_Paulo', now()))::date
    ) as code
  `)).code)
  const codeAlphabet = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/
  assert(codeAlphabet.test(codeNew) && codeAlphabet.test(codeToday) && codeNew !== codeToday, 'formato do código novo', `${codeNew} ${codeToday}`)
  const savedNew = await one(`
    select
      used_at is null as open,
      prospect_name,
      prospect_whatsapp,
      created_by,
      expires_at = (((timezone('America/Sao_Paulo', now()))::date + 15)::timestamp at time zone 'America/Sao_Paulo') as expiry_ok
    from public.trial_invites
    where code = '${codeNew}'
  `)
  assert(
    savedNew.open === true && savedNew.prospect_name === 'Cliente Novo' && savedNew.prospect_whatsapp === '' && savedNew.created_by === 'evolualab.gestao@gmail.com' && savedNew.expiry_ok === true,
    'código novo sem uso e com validade',
    JSON.stringify(savedNew),
  )
  const afterCreate = Number((await one('select count(*)::int as n from public.trial_invites')).n)
  assert(afterCreate === invitesBefore + 2, 'administrador cria uma linha por chamada', `${invitesBefore} -> ${afterCreate}`)
  const listed = asDoc((await one(`select public.app_monitor_pilot('${tokenOps}') as doc`)).doc).invites as Array<Record<string, unknown>>
  const listedNew = listed.find((row) => row.code === codeNew)
  const listedToday = listed.find((row) => row.code === codeToday)
  assert(listedNew?.status === 'não usado' && listedNew.prospect_name === 'Cliente Novo' && !listedNew.used_at, 'lista mostra o código novo', JSON.stringify(listedNew))
  assert(listedToday?.status === 'não usado' && !listedToday.used_at, 'lista mostra o código de hoje', JSON.stringify(listedToday))
  const untouched = Number((await one(`
    select count(*)::int as n
    from invite_before as before
    join public.trial_invites as invite on invite.code = before.code
    where before.used_at is not distinct from invite.used_at
      and before.prospect_name is not distinct from invite.prospect_name
      and before.expires_at is not distinct from invite.expires_at
      and before.used_by_business_id is not distinct from invite.used_by_business_id
      and before.created_by is not distinct from invite.created_by
  `)).n)
  assert(untouched === invitesBefore, 'códigos antigos permanecem iguais', `${untouched} de ${invitesBefore}`)
  await expectFail('gerar sem sessão', 'anon', null, `select public.app_monitor_create_invite('curto', 'Nao', (timezone('America/Sao_Paulo', now()))::date + 1)`, /Sessão inválida/)
  await expectFail('gerar salão piloto', 'anon', null, `select public.app_monitor_create_invite('${tokenA}', 'Nao', (timezone('America/Sao_Paulo', now()))::date + 1)`, /Sem permissão/)
  await expectFail('gerar outro operador', 'anon', null, `select public.app_monitor_create_invite('${tokenOther}', 'Nao', (timezone('America/Sao_Paulo', now()))::date + 1)`, /Sem permissão/)
  await expectFail('gerar sem nome', 'anon', null, `select public.app_monitor_create_invite('${tokenOps}', '   ', (timezone('America/Sao_Paulo', now()))::date + 1)`, /Informe o nome/)
  await expectFail('gerar data passada', 'anon', null, `select public.app_monitor_create_invite('${tokenOps}', 'Ontem', (timezone('America/Sao_Paulo', now()))::date - 1)`, /validade/)
  const afterReject = Number((await one('select count(*)::int as n from public.trial_invites')).n)
  assert(afterReject === afterCreate, 'recusa não cria código', `${afterCreate} -> ${afterReject}`)
  await db.exec(`
    insert into public.trial_invites (code, prospect_name, expires_at, created_by)
    values ('COLL-IDE1', 'Colisao', now() + interval '14 days', 'teste');
    create or replace function public.trial_make_code()
    returns text
    language plpgsql
    volatile
    set search_path = public
    as $fn$
    declare
      draw int;
    begin
      create temp table if not exists trial_code_draws (n int not null);
      insert into trial_code_draws (n)
      select 0
      where not exists (select 1 from trial_code_draws);
      update trial_code_draws set n = n + 1 returning n into draw;
      if draw = 1 then
        return 'COLL-IDE1';
      elsif draw = 2 then
        return 'RACE-CD01';
      end if;
      return 'FRESH-OK22';
    end;
    $fn$;
    create or replace function public.trial_invite_test_race()
    returns trigger
    language plpgsql
    as $fn$
    begin
      if new.code = 'RACE-CD01' then
        raise unique_violation using message = 'duplicate key value';
      end if;
      return new;
    end;
    $fn$;
    create trigger trial_invite_test_race
    before insert on public.trial_invites
    for each row
    execute function public.trial_invite_test_race();
  `)
  const codeFresh = String((await one(`
    select public.app_monitor_create_invite(
      '${tokenOps}',
      'Cliente Colisao',
      (timezone('America/Sao_Paulo', now()))::date + 14
    ) as code
  `)).code)
  assert(codeFresh === 'FRESH-OK22', 'colisao gera outro código', codeFresh)
  const raceCount = Number((await one(`select count(*)::int as n from public.trial_invites where code = 'RACE-CD01'`)).n)
  const planted = Number((await one(`select count(*)::int as n from public.trial_invites where code = 'COLL-IDE1'`)).n)
  const freshRow = await one(`select used_at is null as open, prospect_name from public.trial_invites where code = 'FRESH-OK22'`)
  assert(raceCount === 0 && planted === 1 && freshRow.open === true && freshRow.prospect_name === 'Cliente Colisao', 'só o código livre entra', JSON.stringify(freshRow))
  await db.exec(`
    drop trigger trial_invite_test_race on public.trial_invites;
    drop function public.trial_invite_test_race();
  `)
  await db.exec(sqlFile('20261223180000_trial_30_dias.sql').match(/create or replace function public\.trial_make_code\(\)[\s\S]*?revoke all on function public\.trial_make_code\(\) from public, anon, authenticated;/)?.[0] ?? '')
  const stillUntouched = Number((await one(`
    select count(*)::int as n
    from invite_before as before
    join public.trial_invites as invite on invite.code = before.code
    where before.used_at is not distinct from invite.used_at
      and before.prospect_name is not distinct from invite.prospect_name
      and before.expires_at is not distinct from invite.expires_at
      and before.used_by_business_id is not distinct from invite.used_by_business_id
      and before.created_by is not distinct from invite.created_by
  `)).n)
  const bizSame = Number((await one(`
    select count(*)::int as n
    from biz_before as before
    join public.businesses as business on business.id = before.id
    where before.name is not distinct from business.name
      and before.status is not distinct from business.status
      and before.founder is not distinct from business.founder
      and before.monthly_price_cents is not distinct from business.monthly_price_cents
      and before.trial_ends_at is not distinct from business.trial_ends_at
      and before.slug is not distinct from business.slug
  `)).n)
  const bizNow = Number((await one('select count(*)::int as n from public.businesses')).n)
  assert(stillUntouched === invitesBefore && bizSame === bizBefore && bizNow === bizBefore, 'salões e códigos antigos intactos', `${stillUntouched}/${invitesBefore} salões ${bizSame}/${bizBefore}`)
  const definerCreate = await one(`select prosecdef from pg_proc where proname = 'app_monitor_create_invite'`)
  assert(definerCreate.prosecdef === true, 'gerar código é security definer')
  const acl = String((await one(`select proacl::text as acl from pg_proc where proname = 'app_monitor_create_invite'`)).acl)
  assert(!/(^|\{|,)=X\//.test(acl), 'público não executa a geração', acl)
  pass('administrador gera código e as outras sessões não')

  await db.exec(`update public.lab_settings set whatsapp = '' where id = 1`)
  const emptyWa = String((await one(`select public.evolua_whatsapp() as phone`)).phone)
  assert(emptyWa === '', 'whatsapp vazio', emptyWa)

  await db.exec(`
    insert into public.clients (business_id, id, name, phone, created_at) values
      ('${bizA}', 'cli-wa-a', 'Ana Whats', '11988887777', '2026-12-29'),
      ('${bizB}', 'cli-wa-b', 'Bia Whats', '11977776666', '2026-12-29');
    insert into public.app_users (id, email, password_hash, name, role, team_role, business_id)
    values ('66666666-6666-4666-8666-666666666666', 'emp-wa@salao.test', 'nao-entra', 'Emp', 'equipe', 'employee', '${bizA}');
    insert into public.members (user_id, business_id, role, email, name)
    values ('66666666-6666-4666-8666-666666666666', '${bizA}', 'employee', 'emp-wa@salao.test', 'Emp');
  `)
  const tokenEmp = String((await one(`select public.app_issue_session('66666666-6666-4666-8666-666666666666') as token`)).token)
  function asList(value: unknown) {
    if (typeof value === 'string') return JSON.parse(value) as Record<string, unknown>[]
    return Array.isArray(value) ? value as Record<string, unknown>[] : []
  }
  const modelsA = asList((await one(`select public.app_whatsapp_modelos('${tokenA}') as doc`)).doc)
  const modelsB = asList((await one(`select public.app_whatsapp_modelos('${tokenB}') as doc`)).doc)
  assert(modelsA.length === 5 && modelsB.length === 5, 'cinco modelos em cada salão', `${modelsA.length} ${modelsB.length}`)
  const names = modelsA.map((item) => String(item.name)).sort()
  assert(names.join('|') === ['Aniversário', 'Confirmação de horário', 'Lembrete', 'Pós-atendimento', 'Retorno'].sort().join('|'), 'modelos padrão', names.join('|'))
  await one(`select public.app_whatsapp_modelos('${tokenA}')`)
  assert(Number((await one(`select count(*)::int as n from public.whatsapp_templates where business_id = '${bizA}'`)).n) === 5, 'a segunda leitura não duplica')
  const idB = String(modelsB[0]?.id)
  await expectFail('whatsapp modelo alheio', 'anon', null, `select public.app_whatsapp_modelo_salvar('${tokenA}', '${idB}', 'Invadido', 'não')`, /outro salão/)
  await expectFail('whatsapp cliente alheio', 'anon', null, `select public.app_whatsapp_destino('${tokenA}', 'cli-wa-b')`, /outro salão/)
  await expectFail('whatsapp historico alheio', 'anon', null, `select public.app_whatsapp_mensagens('${tokenA}', 'cli-wa-b')`, /outro salão/)
  await expectFail('whatsapp envio alheio', 'anon', null, `select public.app_whatsapp_registrar('${tokenA}', 'cli-wa-b', 'out', 'invasão', 'enviada', '')`, /outro salão/)
  await one(`select public.app_whatsapp_registrar('${tokenA}', 'cli-wa-a', 'out', 'oi do A', 'enviada', '')`)
  const ownHistory = asList((await one(`select public.app_whatsapp_mensagens('${tokenA}', 'cli-wa-a') as doc`)).doc)
  assert(ownHistory.length === 1 && ownHistory[0]?.body === 'oi do A', 'histórico do próprio cliente', JSON.stringify(ownHistory))
  await expectFail('whatsapp historico invertido', 'anon', null, `select public.app_whatsapp_mensagens('${tokenB}', 'cli-wa-a')`, /outro salão/)
  assert(Number((await one(`select count(*)::int as n from public.whatsapp_messages where business_id = '${bizB}'`)).n) === 0, 'o outro salão não ganhou a mensagem')
  const authA = asDoc((await one(`select public.app_whatsapp_autorizar('${tokenA}') as doc`)).doc)
  const authB = asDoc((await one(`select public.app_whatsapp_autorizar('${tokenB}') as doc`)).doc)
  const authEmp = asDoc((await one(`select public.app_whatsapp_autorizar('${tokenEmp}') as doc`)).doc)
  assert(authA.can_manage === true && authEmp.can_manage === false, 'empregado não administra o WhatsApp', JSON.stringify({ authA, authEmp }))
  assert(String(authA.instance_name).startsWith('sevo-') && String(authB.instance_name).startsWith('sevo-') && authA.instance_name !== authB.instance_name, 'instância por salão', `${authA.instance_name} ${authB.instance_name}`)
  await one(`select public.app_whatsapp_definir_conexao('${tokenA}', 'connected', '+55 (11) 99999-0000')`)
  await expectFail('whatsapp definir empregado', 'anon', null, `select public.app_whatsapp_definir_conexao('${tokenEmp}', 'connected', '5511888880000')`, /permissão/)
  const linkA = asDoc((await one(`select public.app_whatsapp_conexao('${tokenA}') as doc`)).doc)
  const linkB = asDoc((await one(`select public.app_whatsapp_conexao('${tokenB}') as doc`)).doc)
  assert(linkA.connected_number === '5511999990000' && linkA.state === 'connected', 'número do próprio salão', JSON.stringify(linkA))
  assert(linkB.connected_number === '' && linkB.state === 'disconnected', 'o outro salão não vê a conexão', JSON.stringify(linkB))
  await asRole('anon', null, async () => {
    const seen = asDoc((await one(`select public.app_whatsapp_conexao('${tokenA}') as doc`)).doc)
    assert(seen.connected_number === '5511999990000' && seen.instance_name === authA.instance_name, 'anon com token só lê o próprio salão', JSON.stringify(seen))
  })
  await expectFail('whatsapp tabela anon', 'anon', null, 'select * from public.whatsapp_messages', /permission denied/i)
  await expectFail('whatsapp tabela auth', 'authenticated', USER_A, 'select * from public.whatsapp_connections', /permission denied/i)
  await expectFail('whatsapp modelos internos', 'anon', null, `select public.app_whatsapp_contexto('${tokenA}')`, /permission denied/i)
  const slugBefore = (await one(`select slug from public.businesses where id = '${bizA}'`)).slug
  await db.exec(`update public.businesses set slug = 'studio-demo-evolua' where id = '${bizA}'`)
  const demoAuth = asDoc((await one(`select public.app_whatsapp_autorizar('${tokenA}') as doc`)).doc)
  assert(demoAuth.instance_name === 'studioevo-teste', 'demo fica em studioevo-teste', String(demoAuth.instance_name))
  const slugSql = typeof slugBefore === 'string' ? `'${slugBefore.replace(/'/g, "''")}'` : 'null'
  await db.exec(`update public.businesses set slug = ${slugSql} where id = '${bizA}'`)
  const restored = asDoc((await one(`select public.app_whatsapp_autorizar('${tokenA}') as doc`)).doc)
  assert(String(restored.instance_name).startsWith('sevo-') && restored.instance_name !== 'studioevo-teste', 'ao sair do demo a instância volta', String(restored.instance_name))
  pass('whatsapp não vaza entre salões e o demo fica na instância de teste')

  await renderUi()
  pass('5 tela de teste vencido mostra o botão de contato e #agendar sem slug não expõe salão')

  console.log('\nAceite com dois salões')
  for (const line of results) console.log(line)
}

async function renderUi() {
  const memory = new Map<string, string>()
  const storage = {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => { memory.set(key, value) },
    removeItem: (key: string) => { memory.delete(key) },
    clear: () => memory.clear(),
    key: (index: number) => [...memory.keys()][index] ?? null,
    get length() { return memory.size },
  }
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })
  Object.defineProperty(globalThis, 'sessionStorage', { value: storage, configurable: true })
  const react = await import('react')
  const { renderToStaticMarkup } = await import('react-dom/server')
  const { TrialBanner } = await import('../src/components/TrialBanner.tsx')
  const { BookingAsk } = await import('../src/views/Booking.tsx')
  const ended = renderToStaticMarkup(react.createElement(TrialBanner, {
    access: { status: 'expired', canWrite: false, daysLeft: 0 },
    whatsapp: '',
    salonName: 'Salao B',
  }))
  assert(ended.includes('Seu teste terminou') && ended.includes('data-contact="evolua"') && ended.includes('Falar no WhatsApp'), '5 botão', ended)
  assert(!ended.includes('href='), '5 botão sem número não vira link', ended)
  const linked = renderToStaticMarkup(react.createElement(TrialBanner, {
    access: { status: 'expired', canWrite: false, daysLeft: 0 },
    whatsapp: '11988887777',
    salonName: 'Salao B',
  }))
  assert(linked.includes('https://wa.me/5511988887777'), '5 link', linked)
  const soon = renderToStaticMarkup(react.createElement(TrialBanner, {
    access: { status: 'trial', canWrite: true, daysLeft: 5 },
    whatsapp: '',
    salonName: 'Salao A',
  }))
  assert(soon.includes('trial-banner soon') && soon.includes('faltam 5 dias'), 'faixa curta', soon)
  const calm = renderToStaticMarkup(react.createElement(TrialBanner, {
    access: { status: 'trial', canWrite: true, daysLeft: 12 },
    whatsapp: '',
    salonName: 'Salao A',
  }))
  assert(calm.includes('faltam 12 dias') && !calm.includes('soon'), 'faixa longa', calm)
  const active = renderToStaticMarkup(react.createElement(TrialBanner, {
    access: { status: 'active', canWrite: true, daysLeft: null },
    whatsapp: '11988887777',
    salonName: 'Salao Existente',
  }))
  assert(active === '', 'faixa oculta no active', active)
  const ask = renderToStaticMarkup(react.createElement(BookingAsk))
  assert(ask.includes('Peça o link do salão') && !ask.includes('Corte exclusivo') && !ask.includes('Profissional'), '4 sem slug', ask)
  const { MonitorInviteForm, inviteExpiryDefault } = await import('../src/views/Monitor.tsx')
  assert(inviteExpiryDefault(new Date('2026-12-29T15:00:00Z')) === '2027-01-12', 'validade padrão em 14 dias')
  assert(inviteExpiryDefault(new Date('2026-12-30T02:30:00Z')) === '2027-01-12', 'ainda é 29 de dezembro em São Paulo')
  const shown = renderToStaticMarkup(react.createElement(MonitorInviteForm, {
    visible: true,
    prospect: 'Salao Novo',
    expiresOn: '2027-01-12',
    minDate: '2026-12-29',
    busy: false,
    created: '',
    error: '',
    onProspect: () => {},
    onExpires: () => {},
    onSubmit: () => {},
  }))
  assert(shown.includes('Gerar código') && shown.includes('Cliente') && shown.includes('type="date"') && shown.includes('value="Salao Novo"') && shown.includes('value="2027-01-12"'), 'formulário do administrador', shown)
  const hidden = renderToStaticMarkup(react.createElement(MonitorInviteForm, {
    visible: false,
    prospect: 'Salao Novo',
    expiresOn: '2027-01-12',
    minDate: '2026-12-29',
    busy: false,
    created: '',
    error: '',
    onProspect: () => {},
    onExpires: () => {},
    onSubmit: () => {},
  }))
  assert(hidden === '', 'outra sessão não vê o formulário', hidden)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
