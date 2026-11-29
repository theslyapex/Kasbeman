-- Register authoritative Iranian tax-law sources without importing unverified legal text.
-- This migration is local-first and must not be applied to production without approval.
begin;

alter table public.tax_legal_sources
  add column if not exists source_scope text not null default '';

do $tax_source_scope_constraint$
begin
  if not exists (
    select 1 from pg_constraint
    where conname='tax_legal_sources_scope_check'
      and conrelid='public.tax_legal_sources'::regclass
  ) then
    alter table public.tax_legal_sources
      add constraint tax_legal_sources_scope_check
      check (char_length(source_scope) <= 1000);
  end if;
end;
$tax_source_scope_constraint$;

insert into public.tax_legal_sources
  (id,title,authority,source_type,canonical_url,is_primary_source,trust_level,is_active,source_scope)
values
  (
    '75000000-0000-4000-8000-000000000001',
    'درگاه اطلاع‌رسانی سازمان امور مالیاتی کشور (اینتامدیا)',
    'سازمان امور مالیاتی کشور',
    'tax_authority',
    'https://www.intamedia.ir/',
    true,
    'official',
    true,
    'مرجع رسمی اطلاعیه‌ها، بخشنامه‌ها، دستورالعمل‌ها و مستندات اجرایی سازمان امور مالیاتی؛ برای هر سند باید نشانی مستقیم همان فایل یا صفحه ثبت شود.'
  ),
  (
    '75000000-0000-4000-8000-000000000002',
    'درگاه سازمان امور مالیاتی کشور',
    'سازمان امور مالیاتی کشور',
    'tax_authority',
    'https://tax.gov.ir/',
    false,
    'official',
    true,
    'درگاه رسمی خدمات و اطلاع‌رسانی سازمان؛ منبع راه‌یابی به خدمات رسمی است و به‌تنهایی جایگزین متن ابلاغی یا فایل اصلی سند نیست.'
  ),
  (
    '75000000-0000-4000-8000-000000000003',
    'سامانه مؤدیان',
    'سازمان امور مالیاتی کشور',
    'government_portal',
    'https://tp.tax.gov.ir/',
    false,
    'official',
    true,
    'درگاه رسمی سامانه مؤدیان و کارپوشه؛ فقط مستندات عمومی و قابل ارجاع ثبت می‌شوند و هیچ داده حساب کاربری یا اطلاعات خصوصی مؤدیان استخراج نمی‌شود.'
  ),
  (
    '75000000-0000-4000-8000-000000000004',
    'سامانه ملی قوانین و مقررات',
    'مرجع رسمی ملی قوانین و مقررات کشور',
    'government_portal',
    'https://qavanin.ir/',
    true,
    'official',
    true,
    'مرجع دولتی برای بازیابی متن قوانین و مقررات و بررسی وضعیت اعتبار؛ در صورت وجود نسخه روزنامه رسمی، تطبیق با آن نیز الزامی است.'
  ),
  (
    '75000000-0000-4000-8000-000000000005',
    'روزنامه رسمی جمهوری اسلامی ایران',
    'روزنامه رسمی جمهوری اسلامی ایران',
    'official_gazette',
    'https://rrk.ir/',
    true,
    'official',
    true,
    'مرجع انتشار رسمی قوانین و مقررات؛ شماره، تاریخ انتشار و فایل یا صفحه رسمی انتشار باید برای هر سند ثبت شود.'
  )
on conflict (canonical_url) do update
set title=excluded.title,
    authority=excluded.authority,
    source_type=excluded.source_type,
    is_primary_source=excluded.is_primary_source,
    trust_level=excluded.trust_level,
    is_active=excluded.is_active,
    source_scope=excluded.source_scope,
    updated_at=now();

commit;
