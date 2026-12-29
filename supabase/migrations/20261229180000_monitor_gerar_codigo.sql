-- Gerar um código de convite no painel do administrador.
-- A tabela trial_invites continua sem GRANT e sem policy.
-- Só esta função insere, e só depois de validar o token da sessão
-- e o e-mail da conta de operação.

create or replace function public.app_monitor_create_invite(
  p_token text,
  p_prospect_name text,
  p_expires_on date
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  new_code text;
  attempts int := 0;
  v_name text;
  v_expires timestamptz;
begin
  account := public.app_require_user(p_token);
  if lower(btrim(account.email)) is distinct from 'evolualab.gestao@gmail.com' then
    raise exception 'Sem permissão da Evolua Lab';
  end if;

  v_name := btrim(coalesce(p_prospect_name, ''));
  if char_length(v_name) < 1 then
    raise exception 'Informe o nome do cliente';
  end if;
  if char_length(v_name) > 200 then
    raise exception 'O nome do cliente é longo demais';
  end if;
  if p_expires_on is null or p_expires_on < (timezone('America/Sao_Paulo', now()))::date then
    raise exception 'Informe uma validade de hoje em diante';
  end if;

  -- O código vale até o fim do dia escolhido no fuso de São Paulo.
  v_expires := (p_expires_on + 1)::timestamp at time zone 'America/Sao_Paulo';

  loop
    attempts := attempts + 1;
    if attempts > 8 then
      exit;
    end if;
    new_code := public.trial_make_code();
    if exists (
      select 1
      from public.trial_invites
      where public.normalize_trial_code(code) = public.normalize_trial_code(new_code)
    ) then
      continue;
    end if;
    begin
      insert into public.trial_invites (code, prospect_name, prospect_whatsapp, expires_at, created_by)
      values (new_code, v_name, '', v_expires, account.email);
      return new_code;
    exception
      when unique_violation then
        null;
    end;
  end loop;

  raise exception 'Não consegui gerar um código. Tente de novo.';
end;
$$;

revoke all on function public.app_monitor_create_invite(text, text, date) from public;
grant execute on function public.app_monitor_create_invite(text, text, date) to anon, authenticated;

notify pgrst, 'reload schema';
