\set ON_ERROR_STOP on

-- Notification ownership, read-state permissions and internal-note confidentiality.
RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000001';

-- Membership lifecycle tests suspend user 2; use the reactivated test member (user 5).
INSERT INTO public.member_role_assignments
 (business_id,user_id,role_id,branch_id,status,assigned_by)
VALUES
 (current_setting('kasbeman.test_business_id')::uuid,
  '10000000-0000-4000-8000-000000000005',
  :'ticket_operator_role_id'::uuid,
  current_setting('kasbeman.test_branch_id')::uuid,'active',auth.uid())
ON CONFLICT DO NOTHING;

-- Add comments after assignment so the branch operator is an eligible recipient.
UPDATE public.tickets
SET assignee_user_id='10000000-0000-4000-8000-000000000005'
WHERE id=current_setting('kasbeman.test_primary_ticket_id')::uuid;
INSERT INTO public.ticket_comments (business_id,ticket_id,author_user_id,body,visibility)
VALUES
 (current_setting('kasbeman.test_business_id')::uuid,
  current_setting('kasbeman.test_primary_ticket_id')::uuid,auth.uid(),
  'پیام عمومی پس از تخصیص','public'),
 (current_setting('kasbeman.test_business_id')::uuid,
  current_setting('kasbeman.test_primary_ticket_id')::uuid,auth.uid(),
  'متن محرمانه نباید اعلان شود','internal');

-- Capture the exact event IDs so the recipient test cannot pass on an unrelated
-- lifecycle notification and can verify internal-note suppression.
SELECT id AS public_comment_event_id
FROM public.ticket_events
WHERE ticket_id=current_setting('kasbeman.test_primary_ticket_id')::uuid
 AND actor_user_id=auth.uid() AND event_type='comment_added'
 AND payload->>'visibility'='public'
ORDER BY created_at DESC LIMIT 1 \gset
SELECT set_config('kasbeman.test_public_comment_event_id', :'public_comment_event_id', false);

SELECT id AS internal_comment_event_id
FROM public.ticket_events
WHERE ticket_id=current_setting('kasbeman.test_primary_ticket_id')::uuid
 AND actor_user_id=auth.uid() AND event_type='comment_added'
 AND payload->>'visibility'='internal'
ORDER BY created_at DESC LIMIT 1 \gset
SELECT set_config('kasbeman.test_internal_comment_event_id', :'internal_comment_event_id', false);

DO $notification_owner_scope$
DECLARE
 v_business uuid := current_setting('kasbeman.test_business_id')::uuid;
 v_count integer;
BEGIN
 SELECT count(*) INTO v_count FROM public.notifications
 WHERE business_id=v_business AND user_id=auth.uid();
 IF v_count < 1 THEN
  RAISE EXCEPTION 'Ticket lifecycle events did not create owner notifications';
 END IF;
 IF EXISTS (SELECT 1 FROM public.notifications
   WHERE business_id=v_business AND user_id='10000000-0000-4000-8000-000000000005') THEN
  RAISE EXCEPTION 'A user can read another member notification';
 END IF;
 IF EXISTS (SELECT 1 FROM public.notifications
   WHERE business_id=v_business AND body ILIKE '%یادداشت محرمانه تیم%') THEN
  RAISE EXCEPTION 'Private comment content leaked into notification copy';
 END IF;
END
$notification_owner_scope$;

DO $notification_content_immutable$
BEGIN
 BEGIN
  UPDATE public.notifications SET title='دستکاری اعلان'
  WHERE user_id=auth.uid();
  RAISE EXCEPTION 'API role modified immutable notification content';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END
$notification_content_immutable$;

UPDATE public.notifications SET read_at=now()
WHERE business_id=current_setting('kasbeman.test_business_id')::uuid
 AND user_id=auth.uid() AND read_at IS NULL;

DO $notification_read_state$
BEGIN
 IF EXISTS (SELECT 1 FROM public.notifications
   WHERE business_id=current_setting('kasbeman.test_business_id')::uuid
    AND user_id=auth.uid() AND read_at IS NULL) THEN
  RAISE EXCEPTION 'User could not mark their own notifications as read';
 END IF;
END
$notification_read_state$;

RESET ROLE;
SET ROLE authenticated;
SET request.jwt.claim.sub = '10000000-0000-4000-8000-000000000005';

DO $notification_member_scope$
DECLARE
 v_business uuid := current_setting('kasbeman.test_business_id')::uuid;
 v_count integer;
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM public.notifications
  WHERE business_id=v_business AND user_id=auth.uid()
   AND source_event_id=current_setting('kasbeman.test_public_comment_event_id')::uuid
 ) THEN
  RAISE EXCEPTION 'Public ticket comment did not notify the assigned member';
 END IF;
 IF EXISTS (
  SELECT 1 FROM public.notifications
  WHERE business_id=v_business AND user_id=auth.uid()
   AND source_event_id=current_setting('kasbeman.test_internal_comment_event_id')::uuid
 ) THEN
  RAISE EXCEPTION 'Internal ticket note generated a notification for a member without internal-read permission';
 END IF;
 IF EXISTS (SELECT 1 FROM public.notifications
   WHERE business_id=v_business AND user_id=auth.uid()
    AND body ILIKE '%یادداشت محرمانه تیم%') THEN
  RAISE EXCEPTION 'Internal note was exposed to a member without internal-read permission';
 END IF;
 IF EXISTS (SELECT 1 FROM public.notifications
   WHERE business_id=v_business AND user_id='10000000-0000-4000-8000-000000000001') THEN
  RAISE EXCEPTION 'Member can read the business owner notification rows';
 END IF;
END
$notification_member_scope$;

UPDATE public.notifications SET read_at=now()
WHERE business_id=current_setting('kasbeman.test_business_id')::uuid
 AND user_id=auth.uid() AND read_at IS NULL;

SELECT 'Notification smoke tests passed: per-user RLS, immutable content, own read-state updates, and internal-note confidentiality.' AS result;
