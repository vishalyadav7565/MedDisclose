-- UPFSDA Pharmacy Disclosure & Price Portal - Production Schema
-- Run this in your Supabase SQL Editor (Project -> SQL Editor -> New Query)

create extension if not exists "pgcrypto";

-- 1. Stores Table (One store per owner account, or expandable to multiple)
create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  slug text not null unique check (slug ~ '^[A-Z0-9_-]{3,40}$'),
  pharmacy_name text not null,
  pharmacy_type text not null default 'Retail & Hospital In-Patient Pharmacy',
  hospital_name text not null default '',
  drug_license_number text not null,
  second_drug_license_number text not null default '',
  license_holder_name text not null,
  license_document_url text not null default '',
  store_logo_url text not null default '',
  hospital_logo_url text not null default '',
  premises_address text not null,
  phone text not null,
  email text not null default '',
  timings text not null default 'Open Daily: 08:00 AM – 11:00 PM',
  fsda_order_ref text not null default 'UP FDA Order Dated 01/10/2026',
  pharmacist_name text not null,
  pharmacist_reg_no text not null,
  pharmacist_qualification text not null default 'Registered Pharmacist • UP State Pharmacy Council',
  pharmacist_verified boolean not null default true,
  pharmacist_photo_url text not null default '',
  pharmacist_certificate_url text not null default '',
  last_stock_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Medicines Table
create table if not exists public.medicines (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  manufacturer_name text not null,
  brand_name text not null,
  generic_name text not null,
  batch_number text not null default '',
  expiry_date date,
  category text not null default 'Antibiotics & IV',
  ptr numeric(10, 2) not null check (ptr > 0),
  ptc numeric(10, 2) not null check (ptc > 0),
  mrp numeric(10, 2) check (mrp is null or mrp > 0),
  stock_status text not null default 'Available' check (stock_status in ('Available', 'Out of Stock')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Customer Prescription Requests (from Public QR Page)
create table if not exists public.prescription_requests (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  patient_phone text not null default '',
  note text not null default '',
  file_name text not null default '',
  file_url text not null default '',
  status text not null default 'Pending' check (status in ('Pending', 'Reviewed', 'Fulfilled')),
  created_at timestamptz not null default now()
);

-- 4. Customer Counter / Ward Cart Orders (from Public QR Page)
create table if not exists public.store_orders (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  customer_phone text not null default '',
  items jsonb not null default '[]'::jsonb,
  total_ptc numeric(10, 2) not null default 0,
  status text not null default 'Pending' check (status in ('Pending', 'Ready', 'Completed')),
  created_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_stores_owner_id on public.stores (owner_id);
create index if not exists idx_stores_slug_upper on public.stores (upper(slug));
create index if not exists idx_medicines_store_id on public.medicines (store_id);
create index if not exists idx_rx_requests_store_id on public.prescription_requests (store_id, created_at desc);
create index if not exists idx_store_orders_store_id on public.store_orders (store_id, created_at desc);

-- Triggers for updated_at & last_stock_updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_stores_updated_at on public.stores;
create trigger trg_stores_updated_at
  before update on public.stores
  for each row execute function public.set_updated_at();

drop trigger if exists trg_medicines_updated_at on public.medicines;
create trigger trg_medicines_updated_at
  before update on public.medicines
  for each row execute function public.set_updated_at();

create or replace function public.touch_store_stock_timestamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_store_id uuid;
begin
  target_store_id := coalesce(new.store_id, old.store_id);
  update public.stores
    set last_stock_updated_at = now()
    where id = target_store_id;
  return null;
end;
$$;

drop trigger if exists trg_medicines_touch_store on public.medicines;
create trigger trg_medicines_touch_store
  after insert or update or delete on public.medicines
  for each row execute function public.touch_store_stock_timestamp();

-- Row Level Security (RLS)
alter table public.stores enable row level security;
alter table public.medicines enable row level security;
alter table public.prescription_requests enable row level security;
alter table public.store_orders enable row level security;

-- Stores policies: public read for QR scans, owner-only write
drop policy if exists "Public can view stores" on public.stores;
create policy "Public can view stores"
  on public.stores for select
  to anon, authenticated
  using (true);

drop policy if exists "Authenticated users can create their own store" on public.stores;
create policy "Authenticated users can create their own store"
  on public.stores for insert
  to authenticated
  with check (auth.uid() = owner_id);

drop policy if exists "Owners can update their own store" on public.stores;
create policy "Owners can update their own store"
  on public.stores for update
  to authenticated
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Owners can delete their own store" on public.stores;
create policy "Owners can delete their own store"
  on public.stores for delete
  to authenticated
  using (auth.uid() = owner_id);

-- Medicines policies: public read for QR scans, store-owner write
drop policy if exists "Public can view medicines" on public.medicines;
create policy "Public can view medicines"
  on public.medicines for select
  to anon, authenticated
  using (true);

drop policy if exists "Store owners can insert medicines" on public.medicines;
create policy "Store owners can insert medicines"
  on public.medicines for insert
  to authenticated
  with check (
    exists (
      select 1 from public.stores s
      where s.id = medicines.store_id and s.owner_id = auth.uid()
    )
  );

drop policy if exists "Store owners can update medicines" on public.medicines;
create policy "Store owners can update medicines"
  on public.medicines for update
  to authenticated
  using (
    exists (
      select 1 from public.stores s
      where s.id = medicines.store_id and s.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.stores s
      where s.id = medicines.store_id and s.owner_id = auth.uid()
    )
  );

drop policy if exists "Store owners can delete medicines" on public.medicines;
create policy "Store owners can delete medicines"
  on public.medicines for delete
  to authenticated
  using (
    exists (
      select 1 from public.stores s
      where s.id = medicines.store_id and s.owner_id = auth.uid()
    )
  );

-- Prescription Requests policies: public submit, store-owner read/update
drop policy if exists "Public can submit prescription requests" on public.prescription_requests;
create policy "Public can submit prescription requests"
  on public.prescription_requests for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Store owners can view their prescription requests" on public.prescription_requests;
create policy "Store owners can view their prescription requests"
  on public.prescription_requests for select
  to authenticated
  using (
    exists (
      select 1 from public.stores s
      where s.id = prescription_requests.store_id and s.owner_id = auth.uid()
    )
  );

drop policy if exists "Store owners can update their prescription requests" on public.prescription_requests;
create policy "Store owners can update their prescription requests"
  on public.prescription_requests for update
  to authenticated
  using (
    exists (
      select 1 from public.stores s
      where s.id = prescription_requests.store_id and s.owner_id = auth.uid()
    )
  );

-- Store Orders policies: public submit, store-owner read/update
drop policy if exists "Public can submit store orders" on public.store_orders;
create policy "Public can submit store orders"
  on public.store_orders for insert
  to anon, authenticated
  with check (true);

drop policy if exists "Store owners can view their store orders" on public.store_orders;
create policy "Store owners can view their store orders"
  on public.store_orders for select
  to authenticated
  using (
    exists (
      select 1 from public.stores s
      where s.id = store_orders.store_id and s.owner_id = auth.uid()
    )
  );

drop policy if exists "Store owners can update their store orders" on public.store_orders;
create policy "Store owners can update their store orders"
  on public.store_orders for update
  to authenticated
  using (
    exists (
      select 1 from public.stores s
      where s.id = store_orders.store_id and s.owner_id = auth.uid()
    )
  );

-- Storage Bucket for Pharmacist Photos & Prescription Uploads
insert into storage.buckets (id, name, public)
values ('pharmacy-assets', 'pharmacy-assets', true)
on conflict (id) do nothing;

drop policy if exists "Public read access for pharmacy assets" on storage.objects;
create policy "Public read access for pharmacy assets"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'pharmacy-assets');

drop policy if exists "Authenticated users can upload pharmacist photos" on storage.objects;
create policy "Authenticated users can upload pharmacist photos"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'pharmacy-assets');

drop policy if exists "Authenticated users can update pharmacist photos" on storage.objects;
create policy "Authenticated users can update pharmacist photos"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'pharmacy-assets');

drop policy if exists "Public can upload prescription files" on storage.objects;
create policy "Public can upload prescription files"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'pharmacy-assets' and (storage.foldername(name))[1] = 'prescriptions');
