# معماری مرکز هوشمند قوانین و انطباق مالیاتی کسبمن

## هدف و مرزهای انتشار

مرکز قوانین باید منبع واحد و نسخه‌دار برای وب و اندروید باشد. متن رسمی، تفسیر آموزشی و قواعد اجرایی از یکدیگر جدا نگهداری می‌شوند. هیچ قاعده مالیاتی تا زمان تأیید انسانی و ثبت منبع معتبر نباید وارد موتور محاسبات یا به‌عنوان قانون جاری به کاربر نمایش داده شود.

این سند طرح معماری است؛ به‌تنهایی به معنی ایجاد جدول در Supabase یا بارگذاری متن قوانین نیست.

## مجموعه اسناد

- قانون مالیات‌های مستقیم و اصلاحیه‌ها و الحاقات آن
- قانون مالیات بر ارزش افزوده و اصلاحیه‌ها و الحاقات آن
- قانون پایانه‌های فروشگاهی و سامانه مؤدیان و اصلاحات آن
- قوانین بودجه سنواتی و احکام مالیاتی سالانه
- آیین‌نامه‌ها، تصویب‌نامه‌ها، بخشنامه‌ها، دستورالعمل‌ها و آرای لازم‌الاتباع مرتبط

## مدل داده پیشنهادی

### tax_legal_sources
- id, title, authority, canonical_url, source_type
- trust_level, is_primary_source, last_checked_at
- created_at, updated_at

### tax_legal_documents
- id, document_type, title, issuing_authority
- document_number, adopted_at, published_at
- source_id, canonical_identifier
- lifecycle_status: draft | under_review | published | repealed | archived
- created_at, updated_at

### tax_legal_versions
- id, document_id, version_number
- valid_from, valid_until (exclusive)
- published_at, source_url, source_checksum
- review_status: pending | verified | rejected
- supersedes_version_id, verified_by, verified_at
- unique(document_id, version_number)
- Exclusion constraint planned for overlapping validity periods after confirming the deployed Postgres extension strategy.

### tax_legal_provisions
- id, version_id, parent_provision_id
- provision_kind: article | paragraph | note | بند | تبصره
- provision_number, heading, official_text
- normalized_text, search_vector
- unique(version_id, parent_provision_id, provision_kind, provision_number)

### tax_legal_amendments
- id, source_document_id, target_document_id
- target_provision_id, change_kind
- change_summary, effective_from, effective_until
- before_text_snapshot, after_text_snapshot
- source_version_id, review_status

### tax_rule_sets
- id, rule_key, title, jurisdiction, tax_type
- effective_from, effective_until
- source_provision_ids, rule_payload, review_status
- engine_version, verified_by, verified_at

### tax_content_reviews
- id, entity_type, entity_id, reviewer_id
- decision, notes, reviewed_at
- append-only review history

## انتشار و اعتبار

1. دریافت سند از منبع اولیه یا ثبت ارجاع معتبر.
2. نگهداری فایل اصلی و checksum برای اثبات یکسانی نسخه.
3. استخراج متن و تقسیم‌بندی مواد بدون حذف ساختار حقوقی.
4. مقایسه با نسخه قبل و ثبت دقیق تغییرات.
5. بررسی منبع، تاریخ تصویب، تاریخ ابلاغ و تاریخ اجرا.
6. تأیید متخصص حقوق مالیاتی/حسابداری.
7. انتشار نسخه و قواعد وابسته با بازه اعتبار.
8. اجرای آزمون‌های رگرسیون برای همه سناریوهای مالیاتی متأثر.

نسخه‌ها حذف یا بازنویسی نمی‌شوند. اصلاحیه جدید یک نسخه جدید می‌سازد و سند قبلی را با تاریخ پایان اعتبار مشخص می‌کند. بازه‌های اعتبار برای یک سند نباید هم‌پوشانی داشته باشند.

## امنیت و دسترسی

- RLS برای همه جداول در schema قابل‌دسترسی از Data API الزامی است.
- کاربران احراز هویت‌شده فقط نسخه‌های منتشرشده را می‌خوانند.
- ثبت و انتشار محتوا فقط از مسیر مدیریتی محدود و قابل حسابرسی انجام می‌شود.
- نقش کاربر یا مجوز مالیاتی از user_metadata قابل استخراج نیست.
- جداول صف بررسی، یادداشت داخلی و سوابق تأیید در schema غیرقابل‌دسترسی عمومی نگهداری می‌شوند.
- دسترسی خواندن عمومی/ناشناس در مرحله اول فعال نمی‌شود.

## قرارداد موتور مالیاتی

ورودی هر محاسبه باید شامل تاریخ وقوع، تاریخ صدور، نوع شخص، نوع فعالیت، نوع معامله، قلم کالا/خدمت، محل/وضعیت مؤدی و داده‌های موردنیاز مقرره باشد.

خروجی باید شامل مقدار محاسبه‌شده، وضعیت شمول، قاعده اعمال‌شده، شناسه و نسخه ماده قانونی، بازه اعتبار، منبع، هشدارها و سطح اطمینان باشد.

اگر تاریخ یا اطلاعات لازم ناقص باشد، موتور باید نتیجه را «نیازمند اطلاعات/بررسی» اعلام کند؛ نباید نرخ یا معافیت را حدس بزند.

## منابع اولیه برای گردآوری و راستی‌آزمایی

- سازمان امور مالیاتی کشور: https://www.intamedia.ir/
- سامانه ملی قوانین و مقررات: https://qavanin.ir/

پایگاه‌های تجمیع‌کننده می‌توانند برای کشف سند یا جست‌وجوی ثانویه کمک کنند، اما مرجع نهایی انتشار باید سند اولیه یا نسخه رسمی قابل‌اعتبارسنجی باشد.

## آزمون‌های پذیرش

- بازیابی نسخه صحیح قانون برای یک تاریخ گذشته و تاریخ جاری
- جلوگیری از هم‌پوشانی بازه‌های اعتبار
- حفظ متن قبلی پس از اصلاحیه
- عدم نمایش نسخه پیش‌نویس یا ردشده به کاربران عادی
- ثبت منبع و checksum برای هر نسخه منتشرشده
- عدم انتشار قاعده محاسباتی بدون ارجاع به ماده معتبر و تأیید
- تشخیص داده ناقص و بازگرداندن وضعیت نیازمند بررسی
- جداسازی متن رسمی، خلاصه آموزشی و تفسیر کارشناسی
