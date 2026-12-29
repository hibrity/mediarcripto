create extension if not exists pgcrypto;

create table if not exists public.merchants (
  id uuid primary key references auth.users(id) on delete cascade,
  business_name text not null,
  wallet_address text not null unique,
  preferred_token text not null default 'BRLA',
  webhook_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.charges (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  amount_brl numeric(12,2) not null check (amount_brl > 0),
  amount_token numeric(18,6) not null default 0 check (amount_token >= 0),
  payer_name text,
  payer_cpf text,
  pix_emv text not null,
  external_id text not null unique,
  tx_hash text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  merchant_id uuid not null references public.merchants(id) on delete cascade,
  key_hash text not null unique,
  label text not null,
  created_at timestamptz not null default now()
);

create index if not exists charges_merchant_idx on public.charges (merchant_id);
create index if not exists charges_status_idx on public.charges (status);
create index if not exists charges_external_idx on public.charges (external_id);
create index if not exists api_keys_merchant_idx on public.api_keys (merchant_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists merchants_set_updated_at on public.merchants;
create trigger merchants_set_updated_at
before update on public.merchants
for each row execute function public.set_updated_at();

drop trigger if exists charges_set_updated_at on public.charges;
create trigger charges_set_updated_at
before update on public.charges
for each row execute function public.set_updated_at();

create or replace function public.rotate_api_key(p_label text default 'API Key')
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  merchant_id uuid;
  plain_key text;
begin
  merchant_id := auth.uid();
  if merchant_id is null then
    raise exception 'Unauthorized';
  end if;

  plain_key := 'ponte_' || encode(gen_random_bytes(32), 'hex');
  insert into public.api_keys (merchant_id, key_hash, label)
  values (merchant_id, encode(digest(plain_key, 'sha256'), 'hex'), p_label);
  return plain_key;
end;
$$;

create or replace function public.get_charge(p_charge_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', c.id,
    'amount_brl', c.amount_brl,
    'amount_token', c.amount_token,
    'pix_emv', c.pix_emv,
    'external_id', c.external_id,
    'tx_hash', c.tx_hash,
    'status', c.status,
    'created_at', c.created_at,
    'merchant_wallet', m.wallet_address,
    'preferred_token', m.preferred_token
  )
  from public.charges c
  join public.merchants m on m.id = c.merchant_id
  where c.id = p_charge_id;
$$;

alter table public.merchants enable row level security;
alter table public.charges enable row level security;
alter table public.api_keys enable row level security;

drop policy if exists merchants_select_own on public.merchants;
create policy merchants_select_own on public.merchants
for select to authenticated
using (id = auth.uid());

drop policy if exists merchants_insert_own on public.merchants;
create policy merchants_insert_own on public.merchants
for insert to authenticated
with check (id = auth.uid());

drop policy if exists merchants_update_own on public.merchants;
create policy merchants_update_own on public.merchants
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

drop policy if exists charges_select_own on public.charges;
create policy charges_select_own on public.charges
for select to authenticated
using (merchant_id = auth.uid());

drop policy if exists charges_insert_own on public.charges;
create policy charges_insert_own on public.charges
for insert to authenticated
with check (merchant_id = auth.uid());

drop policy if exists charges_update_own on public.charges;
create policy charges_update_own on public.charges
for update to authenticated
using (merchant_id = auth.uid())
with check (merchant_id = auth.uid());

drop policy if exists api_keys_select_own on public.api_keys;
create policy api_keys_select_own on public.api_keys
for select to authenticated
using (merchant_id = auth.uid());

drop policy if exists api_keys_insert_own on public.api_keys;
create policy api_keys_insert_own on public.api_keys
for insert to authenticated
with check (merchant_id = auth.uid());

revoke all on function public.rotate_api_key(text) from public;
grant execute on function public.rotate_api_key(text) to authenticated;
revoke all on function public.get_charge(uuid) from public;
grant execute on function public.get_charge(uuid) to anon, authenticated;

grant select, insert, update on public.merchants to authenticated;
grant select, insert, update on public.charges to authenticated;
grant select, insert on public.api_keys to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'charges'
  ) then
    alter publication supabase_realtime add table public.charges;
  end if;
end;
$$;
