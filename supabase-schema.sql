create extension if not exists pgcrypto;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text unique not null,
  public_token text unique not null,
  customer_name text not null,
  phone text not null,
  customer_email text not null,
  city text not null,
  area text default '',
  address text not null,
  items jsonb not null,
  subtotal integer not null check (subtotal >= 0),
  shipping integer not null default 0 check (shipping >= 0),
  total integer not null check (total >= 0),
  payment_method text not null default 'COD'
    check (payment_method in ('COD','CARD')),
  payment_status text not null default 'cod'
    check (payment_status in ('cod','unpaid','paid','failed','refunded')),
  safepay_token text,
  webhook_payload jsonb,
  paid_at timestamptz,
  status text not null default 'pending'
    check (status in (
      'awaiting_payment','payment_pending','payment_failed','payment_setup_failed',
      'pending','confirmed','preparing','shipped','delivered','cancelled'
    )),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.orders enable row level security;

-- No public RLS policies are created.
-- Browser clients cannot read or write the orders table directly.
-- Netlify Functions use the Supabase service-role key on the server.
