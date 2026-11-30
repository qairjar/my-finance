-- My Finance: lock this Supabase project to one owner.
-- Run once in Supabase Dashboard -> SQL Editor -> New query.

begin;

-- Reject creation or email changes for any account except the owner.
create or replace function public.enforce_my_finance_owner_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if lower(coalesce(new.email, '')) <> 'kairzhar@gmail.com' then
    raise exception 'This My Finance instance is private.';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_my_finance_owner_email on auth.users;
create trigger enforce_my_finance_owner_email
before insert or update of email on auth.users
for each row execute function public.enforce_my_finance_owner_email();

-- Remove any older permissive policies on these two private tables,
-- then enforce row ownership at the database level.
alter table public.finance_settings enable row level security;
alter table public.transactions enable row level security;

do $$
declare
  p record;
begin
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('finance_settings', 'transactions')
  loop
    execute format('drop policy if exists %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end;
$$;

create policy "owner only finance settings"
on public.finance_settings
for all
to authenticated
using (auth.uid() = user_id and lower(coalesce(auth.jwt() ->> 'email', '')) = 'kairzhar@gmail.com')
with check (auth.uid() = user_id and lower(coalesce(auth.jwt() ->> 'email', '')) = 'kairzhar@gmail.com');

create policy "owner only transactions"
on public.transactions
for all
to authenticated
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

commit;
