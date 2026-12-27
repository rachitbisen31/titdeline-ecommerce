-- 1. ENUMS FOR BETTER DATA INTEGRITY & UI PREDICTABILITY
create type task_priority as enum ('low', 'medium', 'high');
create type task_status as enum ('todo', 'doing', 'done');

-- 2. UPGRADED TASKS TABLE
create table tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  category text not null default '' check (char_length(category) <= 40),
  priority task_priority not null default 'medium',
  status task_status not null default 'todo',
  due_date timestamptz, -- Improved timezone awareness
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. UPGRADED ACTIVITY TABLE
create table activity (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  task_id uuid references tasks(id) on delete set null, -- Retains history even if task is deleted
  action text not null, -- e.g., 'Added', 'Updated', 'Deleted', 'Status Changed'
  title text not null,
  details text, -- Rich human-readable context like 'Changed status from todo to doing'
  created_at timestamptz not null default now()
);

-- 4. AUTOMATIC UPDATED_AT TRIGGER
create or replace function handle_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_tasks_updated_at
  before update on tasks for each row execute function handle_updated_at();

-- 5. UPGRADED SMART ACTIVITY LOG TRIGGER (Captures exact changes)
create or replace function log_task() 
returns trigger language plpgsql security definer set search_path = public as $$
declare
  t tasks;
  act_user uuid;
  act_type text;
  act_details text;
begin
  if tg_op = 'DELETE' then 
    t := old;
    act_type := 'Deleted';
    act_details := 'Task permanently removed';
  elsif tg_op = 'INSERT' then 
    t := new;
    act_type := 'Added';
    act_details := 'Created task with priority: ' || upper(t.priority::text);
  else 
    t := new;
    if old.status <> new.status then
      act_type := 'Status Changed';
      act_details := 'Status changed from ' || old.status::text || ' to ' || new.status::text;
    elsif old.priority <> new.priority then
      act_type := 'Priority Changed';
      act_details := 'Priority updated from ' || old.priority::text || ' to ' || new.priority::text;
    else
      act_type := 'Updated';
      act_details := 'Task details modified';
    end if;
  end if;

  -- Fallback to authenticated user or table owner
  act_user := coalesce(auth.uid(), t.user_id);

  insert into activity (user_id, task_id, action, title, details) 
  values (act_user, case when tg_op = 'DELETE' then null else t.id end, act_type, t.title, act_details);
  
  return null;
end;
$$;

create trigger task_log 
  after insert or update or delete on tasks 
  for each row execute function log_task();

-- 6. HIGH-PERFORMANCE INDEXING (Optimized for dashboard queries)
create index idx_tasks_user_status_priority on tasks (user_id, status, priority);
create index idx_tasks_due_date on tasks (user_id, due_date) where due_date is not null;
create index idx_activity_user_created_at on activity (user_id, created_at desc);

-- 7. ROW LEVEL SECURITY (RLS) POLICIES
alter table tasks enable row level security;
alter table activity enable row level security;

-- Tasks Policies
create policy own_tasks on tasks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Activity Policies (Safe select and system-only auto-logging)
create policy own_activity_select on activity for select to authenticated 
  using (user_id = auth.uid());

create policy own_activity_insert on activity for insert to authenticated 
  with check (user_id = auth.uid());

-- 8. ENABLE REALTIME
alter publication supabase_realtime add table tasks;
alter publication supabase_realtime add table activity;
