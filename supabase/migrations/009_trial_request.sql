-- 009: teste grátis de 7 dias por solicitação, aprovado pelo administrador.
-- Rodar no SQL Editor do Supabase. Seguro repetir (idempotente).
-- Modelo: status ACTIVE + access_until. access_until nulo = acesso sem prazo (cliente pagante/admin).
-- Passou de access_until, a conta perde acesso sozinha (sem cron): is_active_owner() passa a dar falso.

alter table public.profiles add column if not exists trial_requested_at timestamptz;
alter table public.profiles add column if not exists trial_used boolean not null default false;
alter table public.profiles add column if not exists access_until timestamptz;

create or replace function public.is_active_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                  where user_id = auth.uid() and status = 'ACTIVE'
                    and (access_until is null or access_until > now()));
$$;

create or replace function public.owner_is_active(p_owner uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles
                  where user_id = p_owner and status = 'ACTIVE'
                    and (access_until is null or access_until > now()));
$$;

-- Cliente pede o teste. Só conta PENDING que nunca usou teste e ainda não pediu.
create or replace function public.request_trial()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'nao_autorizado'; end if;
  update public.profiles
     set trial_requested_at = now()
   where user_id = auth.uid()
     and status = 'PENDING'
     and not trial_used
     and trial_requested_at is null;
end $$;

-- Admin aprova: ACTIVE por 7 dias. Uma vez por conta.
create or replace function public.admin_approve_trial(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'nao_autorizado'; end if;
  if p_user = auth.uid() then raise exception 'nao_pode_alterar_a_propria_conta'; end if;
  if exists (select 1 from public.profiles where user_id = p_user and trial_used) then
    raise exception 'teste_ja_usado';
  end if;
  update public.profiles
     set status = 'ACTIVE',
         approved_at = now(),
         trial_used = true,
         access_until = now() + interval '7 days'
   where user_id = p_user and status = 'PENDING';
end $$;

-- Liberar/reativar (pagamento confirmado) = acesso sem prazo.
create or replace function public.admin_set_status(p_user uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'nao_autorizado'; end if;
  if p_status not in ('PENDING','ACTIVE','SUSPENDED') then raise exception 'status_invalido'; end if;
  if p_user = auth.uid() then raise exception 'nao_pode_alterar_a_propria_conta'; end if;
  update public.profiles
     set status = p_status,
         approved_at = case when p_status = 'ACTIVE' then now() else approved_at end,
         access_until = case when p_status = 'ACTIVE' then null else access_until end
   where user_id = p_user;
end $$;

drop function if exists public.admin_list_accounts();
create or replace function public.admin_list_accounts()
returns table (user_id uuid, email text, display_name text, status text, is_admin boolean,
               created_at timestamptz, approved_at timestamptz, business_name text, slug text, appointments_count bigint,
               full_name text, phone text, city text, barbers_range text,
               trial_requested_at timestamptz, trial_used boolean, access_until timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'nao_autorizado'; end if;
  return query
    select p.user_id, p.email, p.display_name, p.status, p.is_admin, p.created_at, p.approved_at,
           b.name, b.slug,
           (select count(*) from public.appointments a where a.business_id = b.id),
           p.full_name, p.phone, p.city, p.barbers_range,
           p.trial_requested_at, p.trial_used, p.access_until
    from public.profiles p
    left join public.businesses b on b.owner_id = p.user_id
    order by (p.status = 'PENDING' and p.trial_requested_at is not null) desc,
             (p.status = 'PENDING') desc, p.created_at desc;
end $$;

revoke all on function public.request_trial() from public, anon;
revoke all on function public.admin_approve_trial(uuid) from public, anon;
revoke all on function public.admin_set_status(uuid, text) from public, anon;
revoke all on function public.admin_list_accounts() from public, anon;
grant execute on function public.request_trial() to authenticated;
grant execute on function public.admin_approve_trial(uuid) to authenticated;
grant execute on function public.admin_set_status(uuid, text) to authenticated;
grant execute on function public.admin_list_accounts() to authenticated;
