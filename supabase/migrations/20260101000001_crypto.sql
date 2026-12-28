create extension if not exists pgcrypto;

alter table public.tenants add column if not exists crypto_enabled boolean not null default false;
alter table public.tenants add column if not exists crypto_api_key_hash text;
alter table public.tenants add column if not exists crypto_api_key_prefix text;
alter table public.tenants add column if not exists crypto_webhook_secret text;
alter table public.tenants add column if not exists crypto_webhook_url text;
alter table public.tenants add column if not exists crypto_mode text not null default 'direct' check (crypto_mode in ('direct', 'dedicated'));
alter table public.ledger_entries alter column amount type numeric(36,18);

create table if not exists public.crypto_wallets (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  asset text not null,
  network text not null,
  address text not null,
  label text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, asset, network, address)
);

create table if not exists public.crypto_charges (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  crypto_wallet_id uuid references public.crypto_wallets(id) on delete cascade,
  provider text not null default 'native',
  external_charge_id text,
  amount numeric(18,2) not null check (amount > 0),
  currency char(3) not null default 'BRL',
  asset text not null,
  network text not null,
  crypto_amount numeric(36,18) not null check (crypto_amount > 0),
  quote_rate numeric(36,18) not null check (quote_rate > 0),
  quote_at timestamptz not null default now(),
  expires_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'confirmed', 'expired', 'failed')),
  payment_tx_id text,
  confirmed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists crypto_charges_external_idx on public.crypto_charges (provider, external_charge_id) where external_charge_id is not null;
create index if not exists crypto_wallets_tenant_idx on public.crypto_wallets (tenant_id);
create index if not exists crypto_charges_tenant_idx on public.crypto_charges (tenant_id);
create index if not exists crypto_charges_status_idx on public.crypto_charges (status);

drop trigger if exists crypto_wallets_set_updated_at on public.crypto_wallets;
create trigger crypto_wallets_set_updated_at
before update on public.crypto_wallets
for each row execute function public.set_updated_at();

drop trigger if exists crypto_charges_set_updated_at on public.crypto_charges;
create trigger crypto_charges_set_updated_at
before update on public.crypto_charges
for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.tenants (owner_id, brand_name, crypto_enabled)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'brand_name', ''), 'Minha Marca'),
    coalesce(nullif(new.raw_user_meta_data ->> 'crypto_enabled', '')::boolean, false)
  );
  return new;
end;
$$;

create or replace function public.rotate_crypto_api_key()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  tenant_id uuid;
  api_key text;
  webhook_secret text;
  key_hash text;
  key_prefix text;
begin
  tenant_id := public.current_tenant_id();
  if tenant_id is null then
    raise exception 'Tenant not found';
  end if;

  api_key := 'med_' || encode(gen_random_bytes(32), 'hex');
  webhook_secret := encode(gen_random_bytes(32), 'hex');
  key_hash := encode(digest(api_key, 'sha256'), 'hex');
  key_prefix := left(api_key, 12);

  update public.tenants
  set crypto_api_key_hash = key_hash,
      crypto_api_key_prefix = key_prefix,
      crypto_webhook_secret = webhook_secret,
      crypto_enabled = true,
      updated_at = now()
  where id = tenant_id;

  return jsonb_build_object(
    'api_key', api_key,
    'webhook_secret', webhook_secret,
    'prefix', key_prefix
  );
end;
$$;

create or replace function public.get_crypto_charge(p_charge_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'id', c.id,
    'asset', c.asset,
    'network', c.network,
    'wallet_address', w.address,
    'crypto_amount', c.crypto_amount,
    'quote_rate', c.quote_rate,
    'quote_at', c.quote_at,
    'expires_at', c.expires_at,
    'status', c.status,
    'payment_tx_id', c.payment_tx_id,
    'created_at', c.created_at
  )
  from public.crypto_charges c
  join public.crypto_wallets w on w.id = c.crypto_wallet_id
  where c.id = p_charge_id;
$$;

alter table public.crypto_wallets enable row level security;
alter table public.crypto_charges enable row level security;

drop policy if exists crypto_wallets_select_own on public.crypto_wallets;
create policy crypto_wallets_select_own on public.crypto_wallets
for select to authenticated
using (tenant_id = public.current_tenant_id());

drop policy if exists crypto_wallets_insert_own on public.crypto_wallets;
create policy crypto_wallets_insert_own on public.crypto_wallets
for insert to authenticated
with check (tenant_id = public.current_tenant_id());

drop policy if exists crypto_wallets_update_own on public.crypto_wallets;
create policy crypto_wallets_update_own on public.crypto_wallets
for update to authenticated
using (tenant_id = public.current_tenant_id())
with check (tenant_id = public.current_tenant_id());

drop policy if exists crypto_charges_select_own on public.crypto_charges;
create policy crypto_charges_select_own on public.crypto_charges
for select to authenticated
using (tenant_id = public.current_tenant_id());

drop policy if exists crypto_charges_insert_own on public.crypto_charges;
create policy crypto_charges_insert_own on public.crypto_charges
for insert to authenticated
with check (tenant_id = public.current_tenant_id());

drop policy if exists crypto_charges_update_own on public.crypto_charges;
create policy crypto_charges_update_own on public.crypto_charges
for update to authenticated
using (tenant_id = public.current_tenant_id())
with check (tenant_id = public.current_tenant_id());

revoke all on function public.rotate_crypto_api_key() from public;
grant execute on function public.rotate_crypto_api_key() to authenticated;
revoke all on function public.get_crypto_charge(uuid) from public;
grant execute on function public.get_crypto_charge(uuid) to anon, authenticated;

grant select, insert, update on public.crypto_wallets to authenticated;
grant select, insert, update on public.crypto_charges to authenticated;
