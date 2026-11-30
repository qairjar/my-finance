-- Reusable goal manager and per-user AI quota.
-- Safe to run repeatedly; all tables are created idempotently.

create extension if not exists pgcrypto;

create table if not exists public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text,
  target_amount numeric(14,2),
  target_date date,
  status text not null default 'active'
    check (status in ('active','completed','paused','archived')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null references public.goals(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  note text,
  contributed_on date not null default current_date,
  created_at timestamptz not null default now()
);

create table if not exists public.goal_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  goal_id uuid not null references public.goals(id) on delete cascade,
  title text not null,
  is_done boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  week_start date not null,
  request_count integer not null default 0 check (request_count >= 0),
  primary key (user_id, week_start)
);

alter table public.goals enable row level security;
alter table public.goal_contributions enable row level security;
alter table public.goal_tasks enable row level security;
alter table public.ai_usage enable row level security;

drop policy if exists "users manage own goals" on public.goals;
create policy "users manage own goals" on public.goals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users manage own goal contributions" on public.goal_contributions;
create policy "users manage own goal contributions" on public.goal_contributions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users manage own goal tasks" on public.goal_tasks;
create policy "users manage own goal tasks" on public.goal_tasks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "users read own AI usage" on public.ai_usage;
create policy "users read own AI usage" on public.ai_usage
  for select using (auth.uid() = user_id);

create index if not exists goals_user_status_idx on public.goals(user_id, status);
create index if not exists goal_contributions_goal_date_idx on public.goal_contributions(goal_id, contributed_on desc);
create index if not exists goal_tasks_goal_order_idx on public.goal_tasks(goal_id, sort_order);
