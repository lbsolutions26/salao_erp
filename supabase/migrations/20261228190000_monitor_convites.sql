-- Monitoramento do piloto. Sem policy anon: a tabela trial_invites
-- continua sem GRANT e sem policy. Só esta função lê, e só depois de
-- validar o token da sessão e o e-mail da conta de operação.

create or replace function public.app_monitor_pilot(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  account public.app_users%rowtype;
  invites jsonb;
  trials jsonb;
  accounts jsonb;
  businesses jsonb;
begin
  account := public.app_require_user(p_token);
  if lower(btrim(account.email)) is distinct from 'evolualab.gestao@gmail.com' then
    raise exception 'Sem permissão da Evolua Lab';
  end if;

  select coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'prospect_name', item.prospect_name,
        'code', item.code,
        'status', item.status,
        'used_at', item.used_at,
        'business_name', item.business_name
      )
      order by item.created_at, item.code
    )
    from (
      select
        invite.prospect_name,
        invite.code,
        case when invite.used_at is null then 'não usado' else 'usado' end as status,
        invite.used_at,
        coalesce(business.name, '') as business_name,
        invite.created_at
      from public.trial_invites as invite
      left join public.businesses as business on business.id = invite.used_by_business_id
    ) as item
  ), '[]'::jsonb)
  into invites;

  select coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'business_id', item.business_id,
        'business_name', item.business_name,
        'owner_name', item.owner_name,
        'owner_email', item.owner_email,
        'trial_started_at', item.trial_started_at,
        'trial_ends_at', item.trial_ends_at,
        'days_remaining', item.days_remaining,
        'founder', item.founder,
        'status', item.status,
        'trial_day', item.trial_day,
        'notice', item.notice,
        'urgent', item.urgent
      )
      order by item.urgent desc, item.days_remaining nulls last, item.business_name
    )
    from (
      select
        business.id as business_id,
        business.name as business_name,
        coalesce(
          (select nullif(btrim(owner_account.name), '')
           from public.app_users as owner_account
           where owner_account.business_id = business.id
             and owner_account.role = 'dono'
           order by owner_account.created_at
           limit 1),
          (select nullif(btrim(member.name), '')
           from public.members as member
           where member.business_id = business.id
             and member.role = 'owner'
           order by member.user_id
           limit 1),
          ''
        ) as owner_name,
        coalesce(
          (select nullif(btrim(owner_account.email), '')
           from public.app_users as owner_account
           where owner_account.business_id = business.id
             and owner_account.role = 'dono'
           order by owner_account.created_at
           limit 1),
          (select nullif(btrim(member.email), '')
           from public.members as member
           where member.business_id = business.id
             and member.role = 'owner'
           order by member.user_id
           limit 1),
          ''
        ) as owner_email,
        business.trial_started_at,
        business.trial_ends_at,
        case
          when business.trial_ends_at is null then null
          else (
            (timezone('America/Sao_Paulo', business.trial_ends_at))::date
            - (timezone('America/Sao_Paulo', now()))::date
          )::int
        end as days_remaining,
        business.founder,
        case
          when business.status = 'cancelled' then 'cancelled'
          when business.status = 'trial'
            and (business.trial_ends_at is null or now() >= business.trial_ends_at) then 'expired'
          else business.status
        end as status,
        case
          when business.trial_started_at is null then null
          else (
            (timezone('America/Sao_Paulo', now()))::date
            - (timezone('America/Sao_Paulo', business.trial_started_at))::date
            + 1
          )::int
        end as trial_day,
        case
          when business.status = 'trial'
            and business.trial_ends_at is not null
            and now() < business.trial_ends_at
            and business.trial_started_at is not null
            and (
              (timezone('America/Sao_Paulo', now()))::date
              - (timezone('America/Sao_Paulo', business.trial_started_at))::date
              + 1
            ) = 25
            then 'Dia 25: avisar no WhatsApp'
          when business.status = 'trial'
            and business.trial_ends_at is not null
            and now() < business.trial_ends_at
            and business.trial_started_at is not null
            and (
              (timezone('America/Sao_Paulo', now()))::date
              - (timezone('America/Sao_Paulo', business.trial_started_at))::date
              + 1
            ) = 29
            then 'Dia 29: avisar no WhatsApp'
          when business.status = 'trial'
            and business.trial_ends_at is not null
            and now() < business.trial_ends_at
            and (
              (timezone('America/Sao_Paulo', business.trial_ends_at))::date
              - (timezone('America/Sao_Paulo', now()))::date
            ) <= 5
            then 'Faltam 5 dias ou menos'
          else ''
        end as notice,
        (
          business.status = 'trial'
          and business.trial_ends_at is not null
          and now() < business.trial_ends_at
          and (
            (
              (timezone('America/Sao_Paulo', business.trial_ends_at))::date
              - (timezone('America/Sao_Paulo', now()))::date
            ) <= 5
            or (
              business.trial_started_at is not null
              and (
                (timezone('America/Sao_Paulo', now()))::date
                - (timezone('America/Sao_Paulo', business.trial_started_at))::date
                + 1
              ) in (25, 29)
            )
          )
        ) as urgent
      from public.businesses as business
      where business.trial_started_at is not null
        and business.status in ('trial', 'expired')
    ) as item
  ), '[]'::jsonb)
  into trials;

  select coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'email', item.email,
        'name', item.name,
        'role', item.role,
        'created_at', item.created_at,
        'business_name', item.business_name
      )
      order by item.created_at desc, item.email
    )
    from (
      select
        account_row.email,
        account_row.name,
        account_row.role,
        account_row.created_at,
        coalesce(business.name, '') as business_name
      from public.app_users as account_row
      left join public.businesses as business on business.id = account_row.business_id
      where account_row.created_at >= now() - interval '14 days'
    ) as item
  ), '[]'::jsonb)
  into accounts;

  select coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'name', item.name,
        'status', item.status,
        'created_at', item.created_at,
        'owner_name', item.owner_name,
        'owner_email', item.owner_email
      )
      order by item.created_at desc, item.name
    )
    from (
      select
        business.name,
        business.status,
        business.created_at,
        coalesce(
          (select nullif(btrim(owner_account.name), '')
           from public.app_users as owner_account
           where owner_account.business_id = business.id
             and owner_account.role = 'dono'
           order by owner_account.created_at
           limit 1),
          (select nullif(btrim(member.name), '')
           from public.members as member
           where member.business_id = business.id
             and member.role = 'owner'
           order by member.user_id
           limit 1),
          ''
        ) as owner_name,
        coalesce(
          (select nullif(btrim(owner_account.email), '')
           from public.app_users as owner_account
           where owner_account.business_id = business.id
             and owner_account.role = 'dono'
           order by owner_account.created_at
           limit 1),
          (select nullif(btrim(member.email), '')
           from public.members as member
           where member.business_id = business.id
             and member.role = 'owner'
           order by member.user_id
           limit 1),
          ''
        ) as owner_email
      from public.businesses as business
      where business.created_at >= now() - interval '14 days'
    ) as item
  ), '[]'::jsonb)
  into businesses;

  return jsonb_build_object(
    'invites', invites,
    'trials', trials,
    'accounts', accounts,
    'businesses', businesses
  );
end;
$$;

revoke all on function public.app_monitor_pilot(text) from public;
grant execute on function public.app_monitor_pilot(text) to anon, authenticated;

notify pgrst, 'reload schema';
