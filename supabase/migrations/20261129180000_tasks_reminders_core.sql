-- Tasks, assignments, due dates and scheduled reminders.
-- Local-first: production rollout requires separate review and explicit approval.
begin;

insert into public.permissions
  (permission_key,module_key,action_key,label_fa,description_fa,is_sensitive)
values
 ('tasks.read','tasks','read','مشاهده وظایف','مشاهده وظایف محدوده مجاز',false),
 ('tasks.create','tasks','create','ایجاد وظیفه','ثبت وظیفه جدید',false),
 ('tasks.update','tasks','update','ویرایش وظیفه','ویرایش شرح، اولویت و وضعیت وظیفه',false),
 ('tasks.assign','tasks','assign','تخصیص وظیفه','تخصیص وظیفه به اعضای فعال کسب‌وکار',true),
 ('tasks.archive','tasks','archive','بایگانی وظیفه','بایگانی وظایف تکمیل‌شده یا لغوشده',true)
on conflict (permission_key) do nothing;

-- Existing owner/admin roles receive the full task permission set.
insert into public.role_permissions (business_id,role_id,permission_key)
select r.business_id,r.id,p.permission_key
from public.roles r
join public.permissions p on p.permission_key like 'tasks.%'
where r.is_system and r.role_key in ('owner','admin')
on conflict do nothing;

-- Existing member roles can see tasks, but cannot create or change them by default.
insert into public.role_permissions (business_id,role_id,permission_key)
select r.business_id,r.id,'tasks.read'
from public.roles r
where r.is_system and r.role_key='member'
on conflict do nothing;

-- The business bootstrap RPC creates system roles after this migration as well.
create or replace function private.seed_member_task_read_permission()
returns trigger
language plpgsql
security definer
set search_path = ''
as $seed_member_task_read$
begin
  if new.is_system and new.role_key='member' then
    insert into public.role_permissions(business_id,role_id,permission_key)
    values(new.business_id,new.id,'tasks.read')
    on conflict do nothing;
  end if;
  return new;
end;
$seed_member_task_read$;
revoke all on function private.seed_member_task_read_permission() from public,anon,authenticated;
create trigger roles_seed_member_task_read
  after insert on public.roles
  for each row execute function private.seed_member_task_read_permission();

create table public.tasks (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 branch_id uuid,
 title text not null,
 description text,
 status text not null default 'todo',
 priority text not null default 'normal',
 assignee_user_id uuid references auth.users(id) on delete restrict,
 customer_id uuid,
 ticket_id uuid,
 due_at timestamptz,
 reminder_at timestamptz,
 reminder_sent_at timestamptz,
 completed_at timestamptz,
 archived_at timestamptz,
 created_by uuid not null references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 constraint tasks_business_id_id_unique unique(business_id,id),
 constraint tasks_branch_fkey foreign key(business_id,branch_id)
   references public.branches(business_id,id) on delete restrict,
 constraint tasks_customer_fkey foreign key(business_id,customer_id)
   references public.customers(business_id,id) on delete restrict,
 constraint tasks_ticket_fkey foreign key(business_id,ticket_id)
   references public.tickets(business_id,id) on delete restrict,
 constraint tasks_title_length check(char_length(btrim(title)) between 3 and 200),
 constraint tasks_description_length check(description is null or char_length(description)<=5000),
 constraint tasks_status_check check(status in ('todo','in_progress','done','cancelled')),
 constraint tasks_priority_check check(priority in ('low','normal','high','urgent')),
 constraint tasks_reminder_shape check(reminder_at is null or (due_at is not null and reminder_at<=due_at)),
 constraint tasks_completion_shape check((status='done' and completed_at is not null) or (status<>'done' and completed_at is null))
);
create index tasks_business_branch_status_due_idx
 on public.tasks(business_id,branch_id,status,due_at) where archived_at is null;
create index tasks_business_assignee_due_idx
 on public.tasks(business_id,assignee_user_id,due_at) where archived_at is null and assignee_user_id is not null;
create index tasks_reminder_pending_idx
 on public.tasks(reminder_at) where reminder_at is not null and reminder_sent_at is null and archived_at is null;

create table public.task_events (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null,
 task_id uuid not null,
 actor_user_id uuid not null references auth.users(id) on delete restrict,
 event_type text not null,
 payload jsonb not null default '{}'::jsonb,
 created_at timestamptz not null default now(),
 constraint task_events_task_fkey foreign key(business_id,task_id)
  references public.tasks(business_id,id) on delete restrict,
 constraint task_events_type_check check(event_type in ('created','status_changed','assignee_changed','due_changed','archived'))
);
create index task_events_task_created_idx on public.task_events(business_id,task_id,created_at desc);

create or replace function private.user_has_business_permission(
 p_business_id uuid,p_user_id uuid,p_permission_key text,p_branch_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $user_task_permission$
 select exists(
  select 1
  from public.business_members bm
  join public.member_role_assignments mra
   on mra.business_id=bm.business_id and mra.user_id=bm.user_id and mra.status='active'
  join public.roles r
   on r.business_id=mra.business_id and r.id=mra.role_id and r.status='active'
  join public.role_permissions rp
   on rp.business_id=r.business_id and rp.role_id=r.id and rp.permission_key=p_permission_key
  where bm.business_id=p_business_id and bm.user_id=p_user_id and bm.status='active'
   and ((p_branch_id is null and mra.branch_id is null)
    or (p_branch_id is not null and (mra.branch_id is null or mra.branch_id=p_branch_id)))
 );
$user_task_permission$;
revoke all on function private.user_has_business_permission(uuid,uuid,text,uuid)
 from public,anon,authenticated;

create or replace function private.guard_task_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $guard_task$
begin
 if tg_op='INSERT' then
  if new.status<>'todo' or new.completed_at is not null or new.archived_at is not null then
   raise exception 'New tasks must start as todo and unarchived' using errcode='23514';
  end if;
  if new.created_by is distinct from (select auth.uid()) then
   raise exception 'Task creator must be the authenticated user' using errcode='42501';
  end if;
  if new.assignee_user_id is not null then
   if not private.has_business_permission(new.business_id,'tasks.assign',new.branch_id) then
    raise exception 'Task assignment permission required' using errcode='42501';
   end if;
   if not private.user_has_business_permission(new.business_id,new.assignee_user_id,'tasks.read',new.branch_id) then
    raise exception 'Task assignee must be an active member with task read access' using errcode='23514';
   end if;
  end if;
 else
  -- The scheduled reminder worker may only set this internal delivery marker.
  if new.reminder_sent_at is distinct from old.reminder_sent_at
   and new.business_id is not distinct from old.business_id
   and new.branch_id is not distinct from old.branch_id
   and new.title is not distinct from old.title
   and new.description is not distinct from old.description
   and new.status is not distinct from old.status
   and new.priority is not distinct from old.priority
   and new.assignee_user_id is not distinct from old.assignee_user_id
   and new.customer_id is not distinct from old.customer_id
   and new.ticket_id is not distinct from old.ticket_id
   and new.due_at is not distinct from old.due_at
   and new.reminder_at is not distinct from old.reminder_at
   and new.completed_at is not distinct from old.completed_at
   and new.archived_at is not distinct from old.archived_at
   and new.created_by is not distinct from old.created_by
   and new.created_at is not distinct from old.created_at
   and new.updated_at is not distinct from old.updated_at then
   return new;
  end if;

  if new.id is distinct from old.id
   or new.business_id is distinct from old.business_id
   or new.branch_id is distinct from old.branch_id
   or new.created_by is distinct from old.created_by
   or new.created_at is distinct from old.created_at
   or new.reminder_sent_at is distinct from old.reminder_sent_at then
   raise exception 'Task identity and tenant scope are immutable' using errcode='42501';
  end if;

  if new.assignee_user_id is distinct from old.assignee_user_id then
   if not private.has_business_permission(new.business_id,'tasks.assign',new.branch_id) then
    raise exception 'Task assignment permission required' using errcode='42501';
   end if;
   if new.assignee_user_id is not null and not private.user_has_business_permission(
    new.business_id,new.assignee_user_id,'tasks.read',new.branch_id
   ) then
    raise exception 'Task assignee must be an active member with task read access' using errcode='23514';
   end if;
  end if;

  if new.archived_at is distinct from old.archived_at then
   if old.archived_at is not null or new.archived_at is null
    or not private.has_business_permission(new.business_id,'tasks.archive',new.branch_id) then
    raise exception 'Task archive permission required; archived tasks cannot be restored directly' using errcode='42501';
   end if;
  end if;

  if (new.title is distinct from old.title
   or new.description is distinct from old.description
   or new.status is distinct from old.status
   or new.priority is distinct from old.priority
   or new.customer_id is distinct from old.customer_id
   or new.ticket_id is distinct from old.ticket_id
   or new.due_at is distinct from old.due_at
   or new.reminder_at is distinct from old.reminder_at)
   and not private.has_business_permission(new.business_id,'tasks.update',new.branch_id) then
   raise exception 'Task update permission required' using errcode='42501';
  end if;
 end if;

 if new.status='done' then
  new.completed_at=coalesce(new.completed_at,now());
 else
  new.completed_at=null;
 end if;
 new.updated_at=now();
 return new;
end;
$guard_task$;
revoke all on function private.guard_task_changes() from public,anon,authenticated;
create trigger tasks_guard_insert before insert on public.tasks
 for each row execute function private.guard_task_changes();
create trigger tasks_guard_update before update on public.tasks
 for each row execute function private.guard_task_changes();

create or replace function private.record_task_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $record_task_event$
declare v_actor uuid := coalesce((select auth.uid()),new.created_by);
begin
 if tg_op='INSERT' then
  insert into public.task_events(business_id,task_id,actor_user_id,event_type,payload)
  values(new.business_id,new.id,v_actor,'created',jsonb_build_object('status',new.status));
 else
  if new.status is distinct from old.status then
   insert into public.task_events(business_id,task_id,actor_user_id,event_type,payload)
   values(new.business_id,new.id,v_actor,'status_changed',jsonb_build_object('from',old.status,'to',new.status));
  end if;
  if new.assignee_user_id is distinct from old.assignee_user_id then
   insert into public.task_events(business_id,task_id,actor_user_id,event_type,payload)
   values(new.business_id,new.id,v_actor,'assignee_changed','{}'::jsonb);
  end if;
  if new.due_at is distinct from old.due_at or new.reminder_at is distinct from old.reminder_at then
   insert into public.task_events(business_id,task_id,actor_user_id,event_type,payload)
   values(new.business_id,new.id,v_actor,'due_changed','{}'::jsonb);
  end if;
  if new.archived_at is distinct from old.archived_at and new.archived_at is not null then
   insert into public.task_events(business_id,task_id,actor_user_id,event_type,payload)
   values(new.business_id,new.id,v_actor,'archived','{}'::jsonb);
  end if;
 end if;
 return new;
end;
$record_task_event$;
revoke all on function private.record_task_event() from public,anon,authenticated;
create trigger tasks_record_event_insert after insert on public.tasks
 for each row execute function private.record_task_event();
create trigger tasks_record_event_update after update of status,assignee_user_id,due_at,reminder_at,archived_at on public.tasks
 for each row execute function private.record_task_event();

create or replace function private.task_event_append_only()
returns trigger language plpgsql set search_path=''
as $task_event_append_only$
begin
 raise exception 'Task events are append-only' using errcode='42501';
end;
$task_event_append_only$;
revoke all on function private.task_event_append_only() from public,anon,authenticated;
create trigger task_events_no_mutation before update or delete on public.task_events
 for each row execute function private.task_event_append_only();

alter table public.tasks enable row level security;
alter table public.task_events enable row level security;
create policy tasks_select_permission on public.tasks
 for select to authenticated
 using(private.has_business_permission(business_id,'tasks.read',branch_id));
create policy tasks_insert_permission on public.tasks
 for insert to authenticated
 with check(created_by=(select auth.uid())
  and private.has_business_permission(business_id,'tasks.create',branch_id));
create policy tasks_update_permission on public.tasks
 for update to authenticated
 using(private.has_business_permission(business_id,'tasks.read',branch_id)
  and (private.has_business_permission(business_id,'tasks.update',branch_id)
   or private.has_business_permission(business_id,'tasks.assign',branch_id)
   or private.has_business_permission(business_id,'tasks.archive',branch_id)))
 with check(private.has_business_permission(business_id,'tasks.read',branch_id)
  and (private.has_business_permission(business_id,'tasks.update',branch_id)
   or private.has_business_permission(business_id,'tasks.assign',branch_id)
   or private.has_business_permission(business_id,'tasks.archive',branch_id)));
create policy task_events_select_permission on public.task_events
 for select to authenticated using(exists(
  select 1 from public.tasks t where t.business_id=task_events.business_id and t.id=task_events.task_id
   and private.has_business_permission(t.business_id,'tasks.read',t.branch_id)
 ));
revoke all on table public.tasks,public.task_events from public,anon,authenticated;
grant select on public.tasks,public.task_events to authenticated;
grant insert(business_id,branch_id,title,description,status,priority,assignee_user_id,customer_id,ticket_id,due_at,reminder_at,created_by)
 on public.tasks to authenticated;
grant update(title,description,status,priority,assignee_user_id,customer_id,ticket_id,due_at,reminder_at,archived_at)
 on public.tasks to authenticated;

-- Generic notification copy avoids leaking task descriptions or customer data.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check
 check(notification_type in ('ticket','sale','task'));

create or replace function private.notify_task_event()
returns trigger language plpgsql security definer set search_path=''
as $notify_task_event$
declare v_task public.tasks%rowtype; v_title text;
begin
 select t.* into v_task from public.tasks t
 where t.business_id=new.business_id and t.id=new.task_id;
 if not found then return new; end if;
 v_title:=case new.event_type
  when 'created' then 'وظیفه جدید ثبت شد'
  when 'status_changed' then 'وضعیت وظیفه تغییر کرد'
  when 'assignee_changed' then 'مسئول وظیفه تغییر کرد'
  when 'due_changed' then 'موعد وظیفه تغییر کرد'
  when 'archived' then 'وظیفه بایگانی شد'
  else 'به‌روزرسانی وظیفه' end;
 insert into public.notifications(business_id,user_id,notification_type,source_event_id,title,body,href)
 select new.business_id,recipients.user_id,'task',new.id,v_title,
  'یک وظیفه در فضای کاری شما به‌روزرسانی شده است.',
  '/dashboard/'||new.business_id::text||'/tasks?taskId='||new.task_id::text
 from (
  select v_task.created_by as user_id
  union select v_task.assignee_user_id
 ) recipients
 join public.business_members bm on bm.business_id=new.business_id
  and bm.user_id=recipients.user_id and bm.status='active'
 where recipients.user_id is not null and recipients.user_id<>new.actor_user_id
 on conflict(user_id,source_event_id) where source_event_id is not null do nothing;
 return new;
end;
$notify_task_event$;
revoke all on function private.notify_task_event() from public,anon,authenticated;
create trigger task_events_create_notifications after insert on public.task_events
 for each row execute function private.notify_task_event();

-- A private scheduled worker sends each reminder once, without exposing a callable RPC.
create or replace function private.process_task_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $process_task_reminders$
declare v_count integer;
begin
 with due_tasks as (
  update public.tasks t set reminder_sent_at=now()
  where t.reminder_at is not null and t.reminder_at<=now()
   and t.reminder_sent_at is null and t.archived_at is null
   and t.status in ('todo','in_progress')
  returning t.id,t.business_id,t.created_by,t.assignee_user_id
 ), reminder_events as (
  select d.*,gen_random_uuid() as event_id from due_tasks d
 )
 insert into public.notifications(business_id,user_id,notification_type,source_event_id,title,body,href)
 select r.business_id,recipients.user_id,'task',r.event_id,
  'یادآوری موعد وظیفه','زمان یادآوری یک وظیفه فرا رسیده است.',
  '/dashboard/'||r.business_id::text||'/tasks?taskId='||r.id::text
 from reminder_events r
 cross join lateral (
  select r.created_by as user_id
  union select r.assignee_user_id
 ) recipients
 join public.business_members bm on bm.business_id=r.business_id
  and bm.user_id=recipients.user_id and bm.status='active'
 where recipients.user_id is not null;
 get diagnostics v_count = row_count;
 return v_count;
end;
$process_task_reminders$;
revoke all on function private.process_task_reminders() from public,anon,authenticated;

-- pg_cron is optional in local standalone PostgreSQL CI; Supabase projects provide it.
do $schedule_task_reminders$
declare v_job_id bigint;
begin
 if exists(select 1 from pg_available_extensions where name='pg_cron') then
  execute 'create extension if not exists pg_cron';
  if to_regclass('cron.job') is not null then
   for v_job_id in execute 'select jobid from cron.job where jobname = $1' using 'kasbeman-task-reminders'
   loop
    execute 'select cron.unschedule($1)' using v_job_id;
   end loop;
   execute 'select cron.schedule($1,$2,$3)'
    using 'kasbeman-task-reminders','* * * * *','select private.process_task_reminders();';
  end if;
 end if;
end;
$schedule_task_reminders$;

commit;
