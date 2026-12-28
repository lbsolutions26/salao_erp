# Piloto do teste grátis de 30 dias

Este arquivo diz como aplicar a migration `supabase/migrations/20261223180000_trial_30_dias.sql` no Supabase do studioevo. A migration está no repositório e **não foi aplicada** no projeto ao vivo nesta entrega. Também **não houve deploy** na Vercel.

Quem aplica é uma pessoa com acesso ao SQL Editor do projeto Supabase do studioevo. O agente que escreveu o código não aplica e não faz o deploy.

## Antes de aplicar

- Os testes da seção 5 da especificação precisam ter passado (`npm run test:trial`, `npm run build`, `npm run check`).
- A migration e o frontend novo entram **na mesma janela**. A migration remove `busy_slots()` sem argumento, o `book_public` antigo e as políticas `anon_read`. O site que está no ar hoje quebra o agendamento público até o frontend novo estar publicado.
- Não gere nem envie código para cliente em potencial antes da aprovação da Naira e do Rodrigo.
- Quem converter do teste não paga implantação. Fora do primeiro lote, a mensalidade é R$ 59, R$ 99 ou R$ 149.
- O primeiro lote, só depois dessa aprovação, é: Estúdio ILLUMINA, Studio Bella Cris, Autêntica Fashion & Beauty, Bruna Oliveira | Estética Facial, Dra. Tassiane Durgante. Esses 5, se converterem, pagam R$ 49 por mês enquanto forem clientes (4900 centavos e `founder = true`).

## Ordem

1. Confirme que as migrations antigas já estão no banco, nesta ordem de nome:
   - `20261207180000_init.sql`
   - `20261208140000_invites.sql`
   - `20261208160000_business_logo.sql`
   - `20261208170000_media.sql`
2. No SQL Editor, execute o arquivo inteiro `20261223180000_trial_30_dias.sql` uma vez.
3. Salões que já existem ficam `status = active`, com slug preenchido a partir do nome. Ninguém perde o acesso. `paid_until` continua nulo, então não há prazo de corte.
4. Inclua o e-mail real das contas de administrador da Evolua Lab. A tabela interna continua `lab_operators`. O e-mail tem de ser o mesmo de `auth.users`:

```sql
insert into public.lab_operators (email) values ('email-real@evolua.com');
```

Não invente esses e-mails. Sem essa linha, a tela `#piloto` não abre para a conta.

5. Grave o WhatsApp da Evolua Lab. O botão da tela de teste encerrado usa só esse número. Enquanto estiver vazio, o botão aparece, mas não abre conversa:

```sql
update public.lab_settings set whatsapp = '5511...' where id = 1;
```

6. Publique o frontend novo na Vercel só depois disso, na mesma janela.

## Como gerar um código

Pela tela: entre com a conta de administrador (o registro interno fica em `lab_operators`) e abra `#piloto`. Informe o nome e o WhatsApp do cliente em potencial e use **Gerar código**. O código vale 14 dias e serve uma vez. A tela não envia nada. Copie e guarde. Só entregue o código depois da aprovação da Naira e do Rodrigo.

Pelo SQL Editor, a sessão não tem e-mail de login, então informe quem está fazendo:

```sql
select public.lab_create_trial_invite('Nome do salão', '5511999990000', 14, 'quem está gerando');
```

O código volta no resultado. A linha fica em `trial_invites` com nome, WhatsApp e autor.

## Como ativar depois do Pix

A ativação grava uma linha em `trial_activations` (quem, quando, plano, preço em centavos, marca de fundador, `paid_until` e o estado anterior) e só então marca o salão como `active`, preenchendo `monthly_price_cents` e `founder`. Os clientes, a agenda, as vendas e os arquivos do teste permanecem. Um `update` direto em `status`, `paid_until`, `monthly_price_cents` ou `founder` é recusado pelo banco.

Pela tela `#piloto`: escolha o salão, o plano e a data **Pago até**, depois **Ativar após Pix**. Os planos são Fundador R$ 49, Mensal R$ 59, Mensal R$ 99 e Mensal R$ 149. Se o nome do salão ou o nome do código for um dos 5 do primeiro lote, a tela já abre em Fundador R$ 49. Com fundador, o banco grava 4900 centavos e `founder = true`.

Pelo SQL Editor, para um dos 5:

```sql
select public.lab_activate_salon(
  'uuid-do-salao',
  timestamptz '2027-01-23 12:00:00-03',
  'Fundador R$ 49',
  'quem está ativando',
  4900,
  true
);
```

Para os demais, use `Mensal R$ 59`, `Mensal R$ 99` ou `Mensal R$ 149`. Se os centavos vierem vazios, a função usa 5900, 9900 ou 14900 conforme o rótulo. Com o sexto argumento `true`, o preço gravado é sempre 4900, mesmo que os centavos enviados sejam outros. R$ 49 sem a marca de fundador é recusado.

```sql
select public.lab_activate_salon(
  'uuid-do-salao',
  timestamptz '2027-01-23 12:00:00-03',
  'Mensal R$ 99',
  'quem está ativando'
);
```

A data tem de ser futura. Para achar o uuid:

```sql
select id, name, status from public.businesses order by name;
```

## Como ver a lista

Na tela `#piloto`, a tabela mostra salão, dono, código, início e fim, dia do teste, status, contagens (profissionais, clientes, agendamentos, vendas), o preço combinado (e a marca fundador, quando houver) e a conversão (`active` com `paid_until`, mais quem ativou). A linha fica destacada no dia 25 e no dia 29, com o texto para avisar no WhatsApp. Esses avisos são manuais.

Pelo SQL Editor:

```sql
select * from public.lab_trial_roster('quem está consultando');
select * from public.lab_open_invites('quem está consultando');
select * from public.trial_activations order by activated_at desc;
```

O dia do teste é o calendário de `America/Sao_Paulo`: dia 1 é a data de início.

## Apagar um teste aos 90 dias

Não há exclusão automática. Quando um teste encerrado passar de 90 dias e a Evolua Lab decidir apagar, faça isso no SQL Editor com o uuid conferido duas vezes. Apagar o salão remove os dados ligados a ele (clientes, agenda, vendas, mídia da tabela). Os arquivos do bucket `salon-media` com prefixo `{uuid}/` precisam ser removidos no Storage na mesma ação. Registre fora do banco quem pediu e quem apagou. Não apague salão `active`.

## O que a migration fecha

- Cadastro de salão novo só com código de teste válido. Sem código, a conta nasce sem salão. Convite de equipe (sócio ou empregado) continua valendo e tem prioridade: não consome o código de teste.
- Salão com teste vencido, cancelado ou plano com `paid_until` no passado continua podendo ler os próprios dados e não consegue alterar, inclusive no bucket `salon-media`.
- A página pública lê só o salão do slug, e só enquanto o acesso está vigente. E-mail e telefone da equipe não saem nessa consulta.
- O teste aceita no máximo 10 profissionais. Salão `active` não tem esse teto.
- `auth.uid()` nulo, como no SQL Editor, não fura o bloqueio das colunas de plano. `monthly_price_cents` e `founder` entram nessa trava. Cliente fundador fica em 4900 centavos.

## Como reverter o essencial

Só reverta se ainda não existir cliente de teste em produção. Reverter com salão em trial apaga o controle do piloto.

1. Restaure as funções antigas `handle_new_user`, `busy_slots()`, `book_public` de 7 argumentos, `create_invite`, `revoke_invite`, `remove_member` e `accept_invite` a partir das migrations anteriores.
2. Recrie a política `member_all` de leitura e escrita para membro e as políticas `anon_read` só se for voltar o site antigo. `anon_read using (true)` volta a abrir dados de todos os salões, inclusive e-mail e telefone da equipe.
3. Remova o trigger `guard_staff_cap` e `guard_business_update` se for abandonar o teto e a trava do plano.
4. Dropar `status`, `trial_started_at`, `trial_ends_at`, `paid_until`, `monthly_price_cents`, `founder`, `slug` e `contact_whatsapp` perde o histórico do piloto, inclusive o preço combinado. Não faça isso se já houver código usado.
5. As tabelas `trial_invites`, `trial_activations`, `lab_operators` e `lab_settings` podem ficar. Elas não têm leitura pública.

Não existe down migration automático. A reversão é manual, no SQL Editor, por quem aplicou.
