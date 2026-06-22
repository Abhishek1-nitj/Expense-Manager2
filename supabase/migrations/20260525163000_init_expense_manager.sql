create extension if not exists pgcrypto;

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  opening_balance numeric(14,2) not null default 0,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('income', 'expense', 'transfer')),
  amount numeric(14,2) not null check (amount > 0),
  category text not null,
  note text not null default '',
  description text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  account_id uuid references public.accounts(id) on delete set null,
  from_account_id uuid references public.accounts(id) on delete set null,
  to_account_id uuid references public.accounts(id) on delete set null,
  constraint transfer_accounts_check check (
    (type <> 'transfer')
    or (from_account_id is not null and to_account_id is not null and from_account_id <> to_account_id)
  )
);

create index if not exists transactions_created_at_idx on public.transactions (created_at desc);
create index if not exists transactions_category_idx on public.transactions (category);
create index if not exists transactions_note_idx on public.transactions (note);

alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;

drop policy if exists "public accounts access" on public.accounts;
create policy "public accounts access"
on public.accounts
for all
to anon, authenticated
using (true)
with check (true);

drop policy if exists "public categories access" on public.categories;
create policy "public categories access"
on public.categories
for all
to anon, authenticated
using (true)
with check (true);

drop policy if exists "public transactions access" on public.transactions;
create policy "public transactions access"
on public.transactions
for all
to anon, authenticated
using (true)
with check (true);

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'accounts'
  ) then
    alter publication supabase_realtime add table public.accounts;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'categories'
  ) then
    alter publication supabase_realtime add table public.categories;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'transactions'
  ) then
    alter publication supabase_realtime add table public.transactions;
  end if;
end
$$;
