-- 008: dados do cadastro (nome completo, WhatsApp, cidade, porte) no perfil.
-- Rodar no SQL Editor do Supabase. Seguro repetir (idempotente).

alter table public.profiles add column if not exists full_name text not null default '';
alter table public.profiles add column if not exists phone text not null default '';
alter table public.profiles add column if not exists city text not null default '';
alter table public.profiles add column if not exists barbers_range text not null default '';
alter table public.profiles add column if not exists terms_accepted_at timestamptz;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (user_id, email, display_name, full_name, phone, city, barbers_range, terms_accepted_at)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(m->>'display_name', ''), 80),
    left(coalesce(m->>'full_name', ''), 100),
    left(regexp_replace(coalesce(m->>'phone', ''), '\D', '', 'g'), 11),
    left(coalesce(m->>'city', ''), 80),
    case when m->>'barbers' in ('1', '2-4', '5+') then m->>'barbers' else '' end,
    case when m->>'terms_accepted_at' is not null then now() else null end
  )
  on conflict (user_id) do nothing;
  return new;
end $$;

-- Lista do administrador com os campos novos (muda o retorno, por isso drop + create).
drop function if exists public.admin_list_accounts();
create or replace function public.admin_list_accounts()
returns table (user_id uuid, email text, display_name text, status text, is_admin boolean,
               created_at timestamptz, approved_at timestamptz, business_name text, slug text, appointments_count bigint,
               full_name text, phone text, city text, barbers_range text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'nao_autorizado'; end if;
  return query
    select p.user_id, p.email, p.display_name, p.status, p.is_admin, p.created_at, p.approved_at,
           b.name, b.slug,
           (select count(*) from public.appointments a where a.business_id = b.id),
           p.full_name, p.phone, p.city, p.barbers_range
    from public.profiles p
    left join public.businesses b on b.owner_id = p.user_id
    order by (p.status = 'PENDING') desc, p.created_at desc;
end $$;

revoke all on function public.admin_list_accounts() from public, anon;
grant execute on function public.admin_list_accounts() to authenticated;
