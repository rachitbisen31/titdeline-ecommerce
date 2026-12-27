create table tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  category text not null default '' check (char_length(category) <= 40),
  priority int not null default 2 check (priority between 1 and 3),
  status text not null default 'todo' check (status in ('todo','doing','done')),
  due_date date,
  created_at timestamptz not null default now()
);
create index on tasks (user_id);
create table activity (
  id bigint generated always as identity primary key,
  user_id uuid not null,
  action text not null,
  title text not null,
  created_at timestamptz not null default now()
);
alter table tasks enable row level security;
alter table activity enable row level security;
create policy own_tasks on tasks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy own_activity on activity for select to authenticated using (user_id = auth.uid());

create function log_task() returns trigger language plpgsql security definer set search_path = public as $$
declare t tasks;
begin
  if tg_op = 'DELETE' then t := old; else t := new; end if;
  insert into activity (user_id, action, title) values (t.user_id,
    case tg_op when 'INSERT' then 'Added' when 'UPDATE' then 'Updated' else 'Deleted' end, t.title);
  return null;
end $$;
create trigger task_log after insert or update or delete on tasks for each row execute function log_task();
alter publication supabase_realtime add table activity;
