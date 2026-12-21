# Correção do link de confirmação de e-mail

Data: 2026-12-21

Sintoma: o e-mail de confirmação de uma conta nova abre `https://salao-erp.vercel.app`. Esse deploy foi removido e a Vercel responde `404 DEPLOYMENT_NOT_FOUND`. O site atual é `https://studioevo-erp.vercel.app`.

## O que o repositório tinha

Não há nenhuma ocorrência de `salao-erp` no código, nas migrações, no README nem no histórico pesquisável do Git. O endereço antigo não está gravado no app.

O cadastro em `src/remote.ts` (`signUpWithPassword`) chamava `supabase.auth.signUp({ email, password })` sem `emailRedirectTo`. Sem esse parâmetro, o Supabase monta o link com o **Site URL** do projeto (Authentication → URL Configuration). Esse valor continua o endereço antigo, fora do repositório.

`requestPasswordReset` já envia `redirectTo: window.location.origin`. Quem pede a troca de senha em `https://studioevo-erp.vercel.app` já manda o endereço novo. Esse retorno também cai no Site URL antigo se o endereço novo não estiver na lista de URLs permitidas.

Variáveis do app: só `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. Nenhuma variável de ambiente da Vercel define o link do e-mail. Não há o que alterar no painel de Environment Variables da Vercel para este bug.

Projeto Supabase usado pelo app: `zjsebhehrfzsjzifhjjv` (`https://zjsebhehrfzsjzifhjjv.supabase.co`).

## O que o app passou a enviar

`signUpWithPassword` agora envia:

```ts
options: { emailRedirectTo: 'https://studioevo-erp.vercel.app' }
```

O Supabase só grava esse destino no e-mail se ele estiver na lista de Redirect URLs. Se não estiver, o link continua caindo no Site URL. Por isso a mudança abaixo no painel é obrigatória. O deploy deste commit na Vercel também é obrigatório: o navegador de produção precisa estar com este código antes do próximo cadastro.

E-mails já enviados não mudam. A pessoa cria a conta de novo ou pede outro envio depois do painel e do deploy.

## Alterar no painel do Supabase

Abrir o projeto `zjsebhehrfzsjzifhjjv`.

### 1. Authentication → URL Configuration

Página: https://supabase.com/dashboard/project/zjsebhehrfzsjzifhjjv/auth/url-configuration

| Campo | Valor |
| --- | --- |
| Site URL | `https://studioevo-erp.vercel.app` |

Redirect URLs — incluir estas entradas:

- `https://studioevo-erp.vercel.app`
- `https://studioevo-erp.vercel.app/**`
- `http://localhost:5173/**`

Redirect URLs — remover, se existirem:

- `https://salao-erp.vercel.app`
- `https://salao-erp.vercel.app/**`
- `https://salao-erp.vercel.app/*`
- qualquer outro item cujo host seja `salao-erp.vercel.app`

Salvar.

### 2. Authentication → Emails → Templates → Confirm signup

Página: https://supabase.com/dashboard/project/zjsebhehrfzsjzifhjjv/auth/templates

No modelo **Confirm signup**, procurar `salao-erp.vercel.app`.

- Se o link do botão for `{{ .ConfirmationURL }}`, manter o modelo. O destino desse link passa a seguir o Site URL e o `emailRedirectTo` do item 1.
- Se o HTML tiver `https://salao-erp.vercel.app` no texto ou no `href`, trocar por `https://studioevo-erp.vercel.app`.
- Se o `href` usar `{{ .SiteURL }}`, manter a variável. Depois do item 1 ela vale `https://studioevo-erp.vercel.app`.

Repetir a busca por `salao-erp.vercel.app` nos modelos **Reset password**, **Magic link**, **Invite** e **Change email address**. Substituir só o host antigo pelo novo, do mesmo jeito.

Não mudar o assunto dos e-mails.

### 3. Vercel

Nenhuma variável de ambiente. Conferir apenas que o projeto publicado em `https://studioevo-erp.vercel.app` recebeu o commit desta correção.
