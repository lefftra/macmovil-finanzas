-- Expenses storage setup
-- Run this in Supabase SQL editor.

alter table public.costs
  add column if not exists file_url text,
  add column if not exists file_path text,
  add column if not exists file_type text,
  add column if not exists file_name text,
  add column if not exists currency text default 'CLP',
  add column if not exists amount_usd numeric,
  add column if not exists exchange_rate numeric,
  add column if not exists is_recurring boolean default false,
  add column if not exists recurring_interval text,
  add column if not exists recurring_parent_id uuid,
  add column if not exists generated_for_month date;

insert into storage.buckets (id, name, public)
values ('expenses', 'expenses', true)
on conflict (id) do nothing;

create policy "Public can view expense files"
on storage.objects
for select
to public
using (bucket_id = 'expenses');

create policy "Authenticated users can upload expense files"
on storage.objects
for insert
to authenticated
with check (bucket_id = 'expenses');

create policy "Authenticated users can delete expense files"
on storage.objects
for delete
to authenticated
using (bucket_id = 'expenses');
