-- Per-user notification center for ticket and sales lifecycle events.
-- This migration is local-first; production rollout requires separate approval.
begin;
create table public.notifications (
 id uuid primary key default gen_random_uuid(),
 business_id uuid not null references public.businesses(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 notification_type text not null,
 source_event_id uuid,
 title text not null,
 body text not null,
 href text not null,
 created_at timestamptz not null default now(),
 read_at timestamptz,
 constraint notifications_type_check check (notification_type in ('ticket','sale')),
 constraint notifications_title_length check (char_length(btrim(title)) between 2 and 120),
 constraint notifications_body_length check (char_length(btrim(body)) between 1 and 240),
 constraint notifications_href_internal check (href like '/dashboard/%')
);
create index notifications_user_unread_idx on public.notifications(user_id,created_at desc) where read_at is null;
create index notifications_business_user_created_idx on public.notifications(business_id,user_id,created_at desc);
create unique index notifications_source_event_user_unique on public.notifications(user_id,source_event_id) where source_event_id is not null;
alter table public.notifications enable row level security;
create policy notifications_select_own_active_membership on public.notifications
 for select to authenticated using (
  user_id=(select auth.uid()) and exists (
   select 1 from public.business_members bm where bm.business_id=notifications.business_id
    and bm.user_id=(select auth.uid()) and bm.status='active'
  )
 );
create policy notifications_update_own_active_membership on public.notifications
 for update to authenticated using (
  user_id=(select auth.uid()) and exists (
   select 1 from public.business_members bm where bm.business_id=notifications.business_id
    and bm.user_id=(select auth.uid()) and bm.status='active'
  )
 ) with check (
  user_id=(select auth.uid()) and exists (
   select 1 from public.business_members bm where bm.business_id=notifications.business_id
    and bm.user_id=(select auth.uid()) and bm.status='active'
  )
 );
create or replace function private.guard_notification_read_state()
returns trigger language plpgsql set search_path=''
as $notification_guard$
begin
 if new.id is distinct from old.id or new.business_id is distinct from old.business_id
  or new.user_id is distinct from old.user_id or new.notification_type is distinct from old.notification_type
  or new.source_event_id is distinct from old.source_event_id or new.title is distinct from old.title
  or new.body is distinct from old.body or new.href is distinct from old.href
  or new.created_at is distinct from old.created_at then
  raise exception 'Notification content is immutable' using errcode='42501';
 end if;
 if old.read_at is not null and new.read_at is null then
  raise exception 'Read notifications cannot be marked unread' using errcode='42501';
 end if;
 return new;
end;
$notification_guard$;
revoke all on function private.guard_notification_read_state() from public,anon,authenticated;
create trigger notifications_read_state_guard before update on public.notifications
 for each row execute function private.guard_notification_read_state();
revoke all on table public.notifications from public,anon,authenticated;
grant select on public.notifications to authenticated;
grant update(read_at) on public.notifications to authenticated;

-- Notification copy is generic: comment text and internal-note content are never copied.
create or replace function private.notify_ticket_event()
returns trigger language plpgsql security definer set search_path=''
as $notify_ticket$
declare
 v_ticket public.tickets%rowtype;
 v_title text;
 v_body text;
begin
 select t.* into v_ticket from public.tickets t
 where t.business_id=new.business_id and t.id=new.ticket_id;
 if not found then return new; end if;
 v_title := case new.event_type
  when 'created' then 'تیکت جدید ثبت شد'
  when 'status_changed' then 'وضعیت تیکت تغییر کرد'
  when 'priority_changed' then 'اولویت تیکت تغییر کرد'
  when 'assignee_changed' then 'مسئول تیکت تغییر کرد'
  when 'comment_added' then 'پیام جدید در تیکت ثبت شد'
  when 'archived' then 'تیکت بایگانی شد'
  else 'به‌روزرسانی تیکت' end;
 v_body := 'شماره تیکت: ' || v_ticket.ticket_number;

 if new.event_type='comment_added' and coalesce(new.payload->>'visibility','public')='internal' then
  insert into public.notifications(business_id,user_id,notification_type,source_event_id,title,body,href)
  select new.business_id,bm.user_id,'ticket',new.id,v_title,v_body,
   '/dashboard/'||new.business_id::text||'/tickets?ticketId='||new.ticket_id::text
  from (select v_ticket.created_by as user_id union select v_ticket.assignee_user_id) recipients
  join public.business_members bm on bm.business_id=new.business_id
   and bm.user_id=recipients.user_id and bm.status='active'
  where recipients.user_id is not null and recipients.user_id<>new.actor_user_id
  on conflict(user_id,source_event_id) where source_event_id is not null do nothing;
 else
  insert into public.notifications(business_id,user_id,notification_type,source_event_id,title,body,href)
  select new.business_id,bm.user_id,'ticket',new.id,v_title,v_body,
   '/dashboard/'||new.business_id::text||'/tickets?ticketId='||new.ticket_id::text
  from (
   select v_ticket.created_by as user_id
   union select v_ticket.requester_user_id
   union select v_ticket.assignee_user_id
  ) recipients
  join public.business_members bm on bm.business_id=new.business_id
   and bm.user_id=recipients.user_id and bm.status='active'
  where recipients.user_id is not null and recipients.user_id<>new.actor_user_id
  on conflict(user_id,source_event_id) where source_event_id is not null do nothing;
 end if;
 return new;
end;
$notify_ticket$;
revoke all on function private.notify_ticket_event() from public,anon,authenticated;
create trigger ticket_events_create_notifications after insert on public.ticket_events
 for each row execute function private.notify_ticket_event();

create or replace function private.notify_sale_status_change()
returns trigger language plpgsql security definer set search_path=''
as $notify_sale$
declare
 v_event_id uuid := gen_random_uuid();
 v_title text;
begin
 if new.status is not distinct from old.status or new.status not in ('confirmed','cancelled') then return new; end if;
 if new.created_by is null or new.created_by=(select auth.uid()) then return new; end if;
 v_title := case new.status when 'confirmed' then 'فاکتور فروش تأیید شد' else 'فاکتور فروش لغو شد' end;
 insert into public.notifications(business_id,user_id,notification_type,source_event_id,title,body,href)
 select new.business_id,bm.user_id,'sale',v_event_id,v_title,
  'شماره فاکتور: '||new.sale_number,'/dashboard/'||new.business_id::text||'/sales'
 from public.business_members bm where bm.business_id=new.business_id
  and bm.user_id=new.created_by and bm.status='active';
 return new;
end;
$notify_sale$;
revoke all on function private.notify_sale_status_change() from public,anon,authenticated;
create trigger sales_status_create_notifications after update of status on public.sales
 for each row execute function private.notify_sale_status_change();
commit;
