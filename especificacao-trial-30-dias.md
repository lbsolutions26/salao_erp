# studioevo. — Especificação: teste grátis de 30 dias (piloto fechado)

Data: 23/12/2026
Decisão: Naira Bassani aprovou o pacote do piloto fechado em 23/12/2026
("Aprovo o pacote do piloto fechado", registrado pela Musa).
Preço pós-teste decidido pela Naira em 23/12/2026: "Sem implantação
para quem converter do teste" — valem os planos mensais do Painel,
R$ 59/99/149 por mês. Tamanho do piloto decidido pela Naira em
23/12/2026: "Começar com 5 clientes" (primeiro lote de 5, lista abaixo). Nada sai para cliente em potencial sem aprovação
da Naira e do Rodrigo.

## 1. Objetivo

Oferecer 30 dias grátis do studioevo. a alguns clientes em potencial
escolhidos, com expiração automática ao fim do prazo, sem pedir cartão,
e com acompanhamento manual da Evolua Lab durante o piloto.

## 2. Estado atual do código (verificado em 23/12/2026, repo lbsolutions26/salao_erp)

- Multi-salão já existe no lado autenticado: tabelas `businesses` e
  `members` com `business_id` em todas as tabelas de dados e RLS por
  `my_business_ids()` (supabase/migrations/20261207180000_init.sql).
- Cadastro (e-mail + senha, confirmação por e-mail) cria um salão novo
  com o usuário como `owner` via `handle_new_user()`, ou entra no salão
  de um convite de equipe pendente
  (supabase/migrations/20261208140000_invites.sql, src/remote.ts).
- Convites de equipe (partner/employee) já existem e funcionam.
- NÃO existe trial/plano/expiração: `businesses` só tem name, phone,
  city, open_min, close_min, demo e logo. Quem se cadastra hoje tem
  acesso completo sem prazo.
- Link público de agendamento é de um salão só: `pullPublic()` faz
  `businesses ... limit(1)` e lê todos os services/staff/prices sem
  filtro de salão; `busy_slots()` retorna agendamentos de todos os
  salões; `book_public()` usa `select id into bid from businesses
  limit 1`. Com vários salões em teste, o link mistura os salões.
- Políticas `anon_read ... using (true)` expõem businesses, services,
  staff (incl. e-mail/telefone da equipe) e staff_prices de todos os
  salões para qualquer visitante.
- Não há gateway de pagamento, cobrança com cartão, e-mail
  transacional nem WhatsApp automático. Avisos do piloto são manuais.

## 3. Regras do piloto (aprovadas)

1. Piloto fechado: código único de convite por cliente escolhido.
   Sem link público aberto de cadastro em teste.
2. Sem cartão. Conversão com ativação manual após Pix, mantendo
   todos os dados criados no teste.
3. Teste de 30 dias corridos a partir da ativação do código/cadastro.
4. Faixa de dias restantes no topo do sistema; aviso mais forte na
   última semana (7 dias ou menos).
5. Tudo liberado no teste, com teto anti-abuso de 10 profissionais
   cadastrados por salão.
6. Ao expirar: somente leitura. Vê agenda, clientes e demais telas,
   mas não cria, altera nem apaga nada. Botão visível para falar com
   a Evolua Lab (WhatsApp). Dados guardados por 90 dias após o fim
   do teste; depois disso podem ser apagados.
7. Lista interna de acompanhamento para a Evolua Lab e avisos manuais
   por WhatsApp nos dias 25 e 29 do teste.
8. Conversão: sem taxa de implantação para quem converter do teste;
   mensalidade conforme o plano escolhido (R$ 59/99/149 por mês,
   planos do Painel). Primeiro lote do piloto: 5 clientes.
9. Desenvolvimento testado com dois salões separados antes de
   liberar para qualquer cliente. Estimativa: 1 a 2 dias.

Primeiro lote do piloto (lista passada pela Naira em 23/12/2026;
um código único de convite para cada um, gerado só depois do
desenvolvimento pronto e testado; nada é enviado a esses clientes
ainda — o texto de convite sai pela Naira, com aprovação dela e do
Rodrigo, quando códigos/link estiverem prontos):

1. Estúdio ILLUMINA
2. Studio Bella Cris
3. Autêntica Fashion & Beauty
4. Bruna Oliveira | Estética Facial
5. Dra. Tassiane Durgante

## 4. Escopo de desenvolvimento (Grok)

### 4.1 Banco de dados (nova migration em supabase/migrations/)

- `businesses`: adicionar
  - `status text` — 'trial' | 'active' | 'expired' | 'cancelled'
  - `trial_started_at timestamptz`
  - `trial_ends_at timestamptz`
  - `paid_until timestamptz` (ativação manual pós-Pix)
  - `created_at timestamptz default now()`
  - `slug text unique` — endereço público do salão
  - `contact_whatsapp text default ''` (para acompanhamento)
- Salões já existentes na migration: `status = 'active'` (ninguém
  perde acesso com a mudança).
- Nova tabela `trial_invites`:
  - `id uuid`, `code text unique` (curto, legível, uso único),
    `prospect_name text`, `prospect_whatsapp text`,
    `created_at`, `expires_at` (validade do código, ex. 14 dias),
    `used_at`, `used_by_business_id`, `created_by text`.
  - RLS: sem leitura pública da tabela; validação/consumo do código
    só via função security definer.
- `handle_new_user()` / fluxo de cadastro: salão novo só nasce em
  trial com código válido; sem código, não cria salão em teste
  (mensagem clara na tela de cadastro). Convite de equipe continua
  funcionando como hoje e tem prioridade sobre código de trial.
- Função `business_access(bid)` ou equivalente: retorna se o salão
  pode escrever (trial dentro do prazo, ou active com paid_until
  vigente/sem prazo). Expiração é calculada pela data, sem depender
  de job rodando: trial vencido lê como expired mesmo se o status
  gravado ainda disser 'trial'.

### 4.2 Permissões (RLS) — parte crítica

- Leitura: membros continuam lendo o próprio salão mesmo expirado
  (somente leitura de verdade, não tela de erro).
- Escrita (insert/update/delete) em todas as tabelas de dados do
  salão e no bucket `salon-media`: só com acesso vigente. Separar
  políticas de leitura e escrita; hoje é uma política `member_all`
  para tudo.
- Público (anon): fechar o `anon_read using (true)`. A página
  pública passa a ler só o salão do slug, só com status trial/active
  vigente, e só os campos necessários (nome, logo, cidade, horários,
  serviços, profissionais agendáveis com nome/cor/horário e preços).
  E-mail e telefone da equipe nunca vão para o público.
- `busy_slots` e `book_public` recebem o slug/business_id e operam
  só naquele salão; salão expirado não aceita agendamento público.
- Teto de 10 profissionais no trial: regra no banco (trigger ou
  função de escrita), não só na tela.

### 4.3 Telas (src/)

- Cadastro: campo de código de convite; erro amigável para código
  inválido, vencido ou já usado. Quem entra por convite de equipe
  não precisa de código.
- Onboarding curto do dono: nome do salão, cidade, WhatsApp de
  contato e slug (sugerido a partir do nome, editável, único).
- Faixa no topo: "Teste grátis: faltam X dias" (X calculado de
  trial_ends_at, fuso America/Sao_Paulo); destaque visual com
  7 dias ou menos; some para salão active.
- Expirado: faixa fixa "Seu teste terminou" + botão WhatsApp da
  Evolua Lab; botões de criar/editar/excluir desabilitados ou
  ocultos em todas as telas, sem quebrar a navegação de leitura.
- Página pública: `#agendar/<slug>` mostra só aquele salão;
  `#agendar` sem slug mostra mensagem pedindo o link do salão
  (não escolhe um salão qualquer).
- Ajustes: mostrar o link público do próprio salão para copiar.

### 4.4 Acompanhamento interno (Evolua Lab)

- Visão interna simples (tela protegida para contas da Evolua Lab ou
  consulta/relatório gerado): salão, dono (nome/e-mail/WhatsApp),
  código usado, início/fim do teste, status, contagens de uso
  (profissionais, clientes, agendamentos, vendas) e conversão
  (active + paid_until).
- Gerar código de convite por cliente a partir dessa visão ou de
  script documentado; registrar prospect_name/whatsapp no código.
- Ativação manual pós-Pix: ação documentada e auditável (quem
  ativou, quando, paid_until), sem SQL solto sem registro.
- Avisos dias 25 e 29: manuais por WhatsApp no piloto; a lista
  interna precisa permitir ver quem está nesses dias.

### 4.5 Fora de escopo neste piloto

- Cobrança automática/cartão, gateway, nota fiscal.
- E-mail/WhatsApp automáticos de aviso.
- Link público aberto de trial (autoatendimento).
- Apagar dados automaticamente aos 90 dias (processo manual
  documentado neste piloto; automação depois).

## 5. Testes de aceitação (obrigatórios antes de liberar)

Com dois salões de teste separados (A e B), mais um salão active
existente:

1. Código válido cria salão em trial com fim = início + 30 dias;
   código reutilizado, vencido ou inexistente é recusado.
2. Cadastro sem código não cria salão em teste; convite de equipe
   continua entrando no salão certo.
3. Salão A não lê nem escreve nenhum dado do salão B (todas as
   tabelas e mídia), logado e deslogado.
4. Página pública de A mostra só serviços/equipe/horários de A;
   agendamento público cai em A; idem B. Sem slug, nenhum salão é
   exposto.
5. Trial com trial_ends_at no passado: lê tudo, não escreve nada
   (tela e API direta), página pública não aceita agendamento,
   botão de contato visível.
6. Ativação manual volta a permitir escrita e mantém todos os
   dados do teste.
7. 11º profissional no trial é recusado; salão active não é afetado
   pelo teto do trial.
8. Salões existentes seguem active e funcionando após a migration.
9. `npm run build` e `npm run check` passam.

## 6. Entrega

- Migration nova versionada no repo, com instrução de aplicação no
  Supabase (quem aplica, ordem e como reverter o essencial).
- Deploy na Vercel só depois dos testes da seção 5.
- Relatório do Grok: o que mudou, como gerar código, como ativar
  cliente pós-Pix, como ver a lista de acompanhamento e resultado
  dos testes com dois salões.
- Nenhum convite sai para cliente em potencial sem aprovação da
  Naira e do Rodrigo. Preço pós-teste já definido (sem implantação
  na conversão; R$ 59/99/149 por mês) e primeiro lote de 5 clientes;
  os 5 do primeiro lote já estão listados na seção 3.
