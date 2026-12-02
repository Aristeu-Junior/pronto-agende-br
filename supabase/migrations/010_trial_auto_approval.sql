-- 010: Instagram e bairro no cadastro + aprovação automática opcional do teste de 7 dias.
-- Rodar DEPOIS da 009, no SQL Editor do Supabase. Seguro repetir (idempotente).
-- A aprovação automática nasce DESLIGADA. O admin liga/desliga no painel Contas.

alter table public.profiles add column if not exists instagram text not null default '';
alter table public.profiles add column if not exists neighborhood text not null default '';
alter table public.profiles add column if not exists trial_auto boolean not null default false;

-- Configurações do app. RLS ligado e sem política: ninguém lê direto, só pelas funções abaixo.
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb
);
alter table public.app_settings enable row level security;
insert into public.app_settings (key, value)
values ('auto_trial', '{"enabled": false, "daily_cap": 5}'::jsonb)
on conflict (key) do nothing;

-- Cadastro: grava Instagram (sem @, minúsculo, só se for um @ válido) e bairro.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  ig text := lower(regexp_replace(left(coalesce(m->>'instagram', ''), 40), '^@', ''));
begin
  if ig !~ '^[a-z0-9._]{2,30}$' then ig := ''; end if;
  insert into public.profiles (user_id, email, display_name, full_name, phone, city, barbers_range,
                               terms_accepted_at, instagram, neighborhood)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(m->>'display_name', ''), 80),
    left(coalesce(m->>'full_name', ''), 100),
    left(regexp_replace(coalesce(m->>'phone', ''), '\D', '', 'g'), 11),
    left(coalesce(m->>'city', ''), 80),
    case when m->>'barbers' in ('1', '2-4', '5+') then m->>'barbers' else '' end,
    case when m->>'terms_accepted_at' is not null then now() else null end,
    ig,
    left(coalesce(m->>'neighborhood', ''), 80)
  )
  on conflict (user_id) do nothing;
  return new;
end $$;

-- Pedido de teste. Se a aprovação automática estiver ligada e tudo conferir, já libera.
-- Não confere: fica na fila manual do admin (nunca é recusado sozinho).
create or replace function public.request_trial()
returns void language plpgsql security definer set search_path = public as $$
declare
  p public.profiles%rowtype;
  s jsonb;
  cap int;
  used_today int;
  dom text;
begin
  if auth.uid() is null then raise exception 'nao_autorizado'; end if;
  select * into p from public.profiles where user_id = auth.uid() for update;
  if not found or p.status <> 'PENDING' or p.trial_used or p.trial_requested_at is not null then return; end if;

  update public.profiles set trial_requested_at = now() where user_id = p.user_id;

  select value into s from public.app_settings where key = 'auto_trial';
  if coalesce((s->>'enabled')::boolean, false) is not true then return; end if;

  cap := coalesce((s->>'daily_cap')::int, 5);
  dom := lower(split_part(p.email, '@', 2));
  select count(*) into used_today from public.profiles
   where trial_auto
     and (approved_at at time zone 'America/Sao_Paulo')::date = (now() at time zone 'America/Sao_Paulo')::date;

  if used_today < cap
     and p.instagram ~ '^[a-z0-9._]{2,30}$'
     and length(trim(p.neighborhood)) >= 2
     and p.phone ~ '^[1-9][1-9]9[0-9]{8}$'
     and dom <> all (array['mailinator.com','guerrillamail.com','10minutemail.com','tempmail.com','temp-mail.org',
                           'yopmail.com','trashmail.com','sharklasers.com','getnada.com','dispostable.com',
                           'maildrop.cc','throwawaymail.com','fakeinbox.com','mohmal.com'])
     and not exists (
       select 1 from public.profiles o
        where o.user_id <> p.user_id
          and (o.trial_used or o.trial_requested_at is not null)
          and (o.phone = p.phone or (o.instagram <> '' and o.instagram = p.instagram))
     )
  then
    update public.profiles
       set status = 'ACTIVE', approved_at = now(), trial_used = true, trial_auto = true,
           access_until = now() + interval '7 days'
     where user_id = p.user_id and status = 'PENDING';
  end if;
end $$;

create or replace function public.admin_get_auto_trial()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'nao_autorizado'; end if;
  return coalesce((select value from public.app_settings where key = 'auto_trial'),
                  '{"enabled": false, "daily_cap": 5}'::jsonb);
end $$;

create or replace function public.admin_set_auto_trial(p_enabled boolean, p_cap int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'nao_autorizado'; end if;
  insert into public.app_settings (key, value)
  values ('auto_trial', jsonb_build_object('enabled', p_enabled, 'daily_cap', greatest(1, least(coalesce(p_cap, 5), 50))))
  on conflict (key) do update set value = excluded.value;
end $$;

drop function if exists public.admin_list_accounts();
create or replace function public.admin_list_accounts()
returns table (user_id uuid, email text, display_name text, status text, is_admin boolean,
               created_at timestamptz, approved_at timestamptz, business_name text, slug text, appointments_count bigint,
               full_name text, phone text, city text, barbers_range text,
               trial_requested_at timestamptz, trial_used boolean, access_until timestamptz,
               instagram text, neighborhood text, trial_auto boolean, dup_contact boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'nao_autorizado'; end if;
  return query
    select p.user_id, p.email, p.display_name, p.status, p.is_admin, p.created_at, p.approved_at,
           b.name, b.slug,
           (select count(*) from public.appointments a where a.business_id = b.id),
           p.full_name, p.phone, p.city, p.barbers_range,
           p.trial_requested_at, p.trial_used, p.access_until,
           p.instagram, p.neighborhood, p.trial_auto,
           exists (select 1 from public.profiles o
                    where o.user_id <> p.user_id
                      and ((p.phone <> '' and o.phone = p.phone)
                           or (p.instagram <> '' and o.instagram = p.instagram)))
    from public.profiles p
    left join public.businesses b on b.owner_id = p.user_id
    order by (p.status = 'PENDING' and p.trial_requested_at is not null) desc,
             (p.status = 'PENDING') desc, p.created_at desc;
end $$;

revoke all on function public.request_trial() from public, anon;
revoke all on function public.admin_get_auto_trial() from public, anon;
revoke all on function public.admin_set_auto_trial(boolean, int) from public, anon;
revoke all on function public.admin_list_accounts() from public, anon;
grant execute on function public.request_trial() to authenticated;
grant execute on function public.admin_get_auto_trial() to authenticated;
grant execute on function public.admin_set_auto_trial(boolean, int) to authenticated;
grant execute on function public.admin_list_accounts() to authenticated;
