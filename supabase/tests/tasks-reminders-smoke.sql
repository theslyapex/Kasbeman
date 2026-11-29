\set ON_ERROR_STOP on

-- Task tenant isolation, branch permissions, workflow guards and reminders.
RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

INSERT INTO public.role_permissions(business_id,role_id,permission_key)
VALUES (:'business_id'::uuid, :'ticket_operator_role_id'::uuid, 'tasks.read')
ON CONFLICT DO NOTHING;

INSERT INTO public.tasks
 (business_id,branch_id,title,description,priority,assignee_user_id,customer_id,ticket_id,due_at,reminder_at,created_by)
VALUES
 (:'business_id'::uuid, :'branch_id'::uuid,'پیگیری مشتری آزمایشی','وظیفه برای بررسی امنیت و اعلان','normal',
  '10000000-0000-4000-8000-000000000005',:'customer_id'::uuid,:'primary_ticket_id'::uuid,
  now()-interval '1 minute',now()-interval '2 minutes',auth.uid())
RETURNING id AS primary_task_id \gset
SELECT set_config('kasbeman.test_primary_task_id', :'primary_task_id', false);

DO $task_owner_scope$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.tasks WHERE id=current_setting('kasbeman.test_primary_task_id')::uuid) THEN
  RAISE EXCEPTION 'Task creator cannot read the task';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.task_events WHERE task_id=current_setting('kasbeman.test_primary_task_id')::uuid AND event_type='created') THEN
  RAISE EXCEPTION 'Task creation event was not recorded';
 END IF;
END
$task_owner_scope$;

RESET ROLE;
-- The private worker is callable only by the database scheduler, not API users.
SELECT private.process_task_reminders() AS reminders_processed;

SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';

DO $task_branch_scope$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.tasks WHERE id=current_setting('kasbeman.test_primary_task_id')::uuid) THEN
  RAISE EXCEPTION 'Assigned branch member cannot read an assigned task';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.notifications
   WHERE user_id=auth.uid() AND notification_type='task' AND title='یادآوری موعد وظیفه') THEN
  RAISE EXCEPTION 'Due task reminder did not create an assignee notification';
 END IF;
END
$task_branch_scope$;

DO $task_update_denied$
DECLARE v_rows integer;
BEGIN
 UPDATE public.tasks SET title='ویرایش غیرمجاز'
 WHERE id=current_setting('kasbeman.test_primary_task_id')::uuid;
 GET DIAGNOSTICS v_rows = ROW_COUNT;
 IF v_rows <> 0 THEN
  RAISE EXCEPTION 'Member changed task without tasks.update';
 END IF;
END
$task_update_denied$;

RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

UPDATE public.tasks SET status='done'
WHERE id=current_setting('kasbeman.test_primary_task_id')::uuid;

DO $task_completion_integrity$
BEGIN
 IF (SELECT completed_at FROM public.tasks WHERE id=current_setting('kasbeman.test_primary_task_id')::uuid) IS NULL THEN
  RAISE EXCEPTION 'Completed task did not receive completed_at';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.task_events WHERE task_id=current_setting('kasbeman.test_primary_task_id')::uuid AND event_type='status_changed') THEN
  RAISE EXCEPTION 'Task status event was not recorded';
 END IF;
END
$task_completion_integrity$;

RESET ROLE;
DO $task_reminder_once$
DECLARE v_before integer; v_after integer;
BEGIN
 SELECT count(*) INTO v_before FROM public.notifications
 WHERE notification_type='task' AND title='یادآوری موعد وظیفه'
  AND source_event_id IS NOT NULL;
 PERFORM private.process_task_reminders();
 SELECT count(*) INTO v_after FROM public.notifications
 WHERE notification_type='task' AND title='یادآوری موعد وظیفه'
  AND source_event_id IS NOT NULL;
 IF v_after<>v_before THEN
  RAISE EXCEPTION 'A task reminder was delivered more than once';
 END IF;
END
$task_reminder_once$;

SELECT 'Task smoke tests passed: branch-scoped RLS, assignment notifications, reminder delivery, workflow permissions and completion timestamps.' AS result;
