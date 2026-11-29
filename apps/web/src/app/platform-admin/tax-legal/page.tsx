import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import {
  addTaxLegalProvisionAction,
  createTaxLegalDocumentAction,
  createTaxLegalSourceAction,
  createTaxLegalVersionAction,
  publishTaxLegalVersionAction,
  reviewTaxLegalVersionAction,
  submitTaxLegalDocumentAction,
} from "@/app/actions/tax-legal-admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "مدیریت مرکزی قوانین مالیاتی | کسبمن" };

type SourceRow = {
  id: string;
  title: string;
  authority: string;
  canonical_url: string;
  source_scope: string;
  is_primary_source: boolean;
  trust_level: string;
  is_active: boolean;
};
type DocumentRow = {
  id: string;
  document_type: string;
  title: string;
  canonical_identifier: string;
  lifecycle_status: string;
  source_id: string;
  adopted_at: string | null;
  published_at: string | null;
};
type VersionRow = {
  id: string;
  document_id: string;
  version_number: number;
  valid_from: string;
  valid_until: string | null;
  source_url: string;
  review_status: string;
  published_at: string | null;
  reviewed_by: string | null;
};

const typeLabels: Record<string, string> = {
  direct_tax_law: "قانون مالیات‌های مستقیم",
  vat_law: "قانون مالیات بر ارزش افزوده",
  taxpayer_system_law: "قانون پایانه‌های فروشگاهی و سامانه مؤدیان",
  annual_budget: "قانون بودجه",
  bylaw: "آیین‌نامه",
  circular: "بخشنامه",
  directive: "دستورالعمل",
  resolution: "تصویب‌نامه",
  ruling: "رأی یا نظر لازم‌الاتباع",
  other: "سند دیگر",
};
const statusLabels: Record<string, string> = {
  draft: "پیش‌نویس",
  under_review: "در انتظار بازبینی",
  published: "منتشرشده",
  repealed: "منسوخ",
  archived: "بایگانی‌شده",
  pending: "در انتظار بررسی",
  verified: "تأییدشده",
  rejected: "ردشده",
};

export default async function PlatformTaxLegalAdminPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string; error?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");
  if (auth.user.app_metadata?.platform_tax_admin !== true) redirect("/dashboard");

  const [sourcesResult, documentsResult, versionsResult] = await Promise.all([
    supabase.from("tax_legal_sources")
      .select("id,title,authority,canonical_url,source_scope,is_primary_source,trust_level,is_active")
      .order("title").limit(200),
    supabase.from("tax_legal_documents")
      .select("id,document_type,title,canonical_identifier,lifecycle_status,source_id,adopted_at,published_at")
      .order("updated_at", { ascending: false }).limit(300),
    supabase.from("tax_legal_versions")
      .select("id,document_id,version_number,valid_from,valid_until,source_url,review_status,published_at,reviewed_by")
      .order("created_at", { ascending: false }).limit(500),
  ]);

  const missingRegistry = [sourcesResult, documentsResult, versionsResult].some((result) =>
    result.error?.code === "42P01" || result.error?.code === "PGRST205"
  );
  if (!missingRegistry && [sourcesResult, documentsResult, versionsResult].some((result) => result.error)) {
    throw new Error("دریافت اطلاعات پنل مدیریت قوانین انجام نشد.");
  }

  const sources = (sourcesResult.data ?? []) as SourceRow[];
  const documents = (documentsResult.data ?? []) as DocumentRow[];
  const versions = (versionsResult.data ?? []) as VersionRow[];
  const sourceById = new Map(sources.map((source) => [source.id, source]));
  const documentById = new Map(documents.map((document) => [document.id, document]));

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="brand" href="/dashboard"><span className="brand-mark">ک</span><span>کسبمن</span></Link>
        <form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form>
      </header>

      <section className="dashboard-heading">
        <span className="section-kicker">KASBEMAN PLATFORM CONTROL PLANE</span>
        <h1>مدیریت مرکزی قوانین مالیاتی</h1>
        <p>ثبت منبع، نسخه‌بندی، بازبینی مستقل و انتشار کنترل‌شده اسناد حقوقی</p>
        <div className="dashboard-shortcuts"><Link className="back-link" href="/dashboard">بازگشت به فضای کاری</Link></div>
      </section>

      {params.notice ? <p className="form-message notice" role="status">{params.notice}</p> : null}
      {params.error ? <p className="form-message error" role="alert">{params.error}</p> : null}

      {missingRegistry ? (
        <section className="business-section"><p className="form-message notice">ساختار رجیستری قوانین روی این محیط نصب نشده است. ابتدا migrationهای محلی باید با موفقیت آزمایش شوند.</p></section>
      ) : (
        <>
          <section className="business-section">
            <div className="business-section-heading">
              <div><h2>وضعیت کتابخانه</h2><p>فقط مدیران مرکزی دارای مجوز server-managed می‌توانند این بخش را مدیریت کنند.</p></div>
            </div>
            <div className="tax-admin-stats">
              <div><strong>{sources.length.toLocaleString("fa-IR")}</strong><span>منبع ثبت‌شده</span></div>
              <div><strong>{documents.length.toLocaleString("fa-IR")}</strong><span>سند حقوقی</span></div>
              <div><strong>{versions.filter((v) => v.review_status === "pending").length.toLocaleString("fa-IR")}</strong><span>نسخه در انتظار بررسی</span></div>
              <div><strong>{versions.filter((v) => v.published_at).length.toLocaleString("fa-IR")}</strong><span>نسخه منتشرشده</span></div>
            </div>
          </section>

          <section className="business-section">
            <div className="business-section-heading"><div><h2>۱. ثبت منبع رسمی</h2><p>فقط دامنه و سند اولیه رسمی را به‌عنوان منبع اصلی ثبت کن؛ منابع بازنشرشده برای کشف سند مناسب‌اند، نه مرجع انتشار.</p></div></div>
            <form action={createTaxLegalSourceAction} className="tax-admin-form">
              <label>عنوان منبع<input name="title" required minLength={3} maxLength={200} placeholder="مثلاً روزنامه رسمی جمهوری اسلامی ایران" /></label>
              <label>مرجع صادرکننده یا مالک منبع<input name="authority" required minLength={2} maxLength={200} placeholder="نام نهاد رسمی" /></label>
              <label>نوع منبع<select name="sourceType" defaultValue="official_document"><option value="official_gazette">روزنامه رسمی</option><option value="government_portal">درگاه دولتی</option><option value="tax_authority">سازمان امور مالیاتی</option><option value="official_document">سند رسمی</option></select></label>
              <label className="tax-admin-wide">نشانی canonical منبع<input name="canonicalUrl" type="url" required placeholder="https://..." /></label>
              <button className="tax-search-button" type="submit">ثبت منبع رسمی</button>
            </form>
            {sources.length ? <div className="tax-admin-list">{sources.map((source) => <div className="tax-admin-row" key={source.id}><div><strong>{source.title}</strong><small>{source.authority} · {source.is_primary_source ? "منبع اولیه" : "درگاه پشتیبان"} · {source.trust_level} · {source.is_active ? "فعال" : "غیرفعال"}</small><p>{source.source_scope}</p><a href={source.canonical_url} target="_blank" rel="noopener noreferrer">مشاهده منبع ↗</a></div><code>{source.id}</code></div>)}</div> : <p className="overview-footnote">هنوز منبعی ثبت نشده است.</p>}
          </section>

          <section className="business-section">
            <div className="business-section-heading"><div><h2>۲. ثبت سند حقوقی</h2><p>هر سند به یک منبع رسمی فعال متصل می‌شود و ابتدا در وضعیت پیش‌نویس قرار می‌گیرد.</p></div></div>
            <form action={createTaxLegalDocumentAction} className="tax-admin-form">
              <label>نوع سند<select name="documentType" defaultValue="direct_tax_law">{Object.entries(typeLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
              <label>عنوان سند<input name="title" required minLength={3} maxLength={300} /></label>
              <label>مرجع صادرکننده<input name="issuingAuthority" required minLength={2} maxLength={200} /></label>
              <label>شماره سند<input name="documentNumber" maxLength={120} /></label>
              <label>شناسه یکتا<input name="canonicalIdentifier" required minLength={3} maxLength={160} placeholder="مثلاً IR-TAX-DIRECT-..." /></label>
              <label>تاریخ تصویب<input name="adoptedAt" type="date" /></label>
              <label>تاریخ انتشار رسمی<input name="publishedAt" type="date" /></label>
              <label>منبع اصلی<select name="sourceId" required defaultValue=""><option value="" disabled>انتخاب منبع رسمی</option>{sources.filter((s) => s.is_active && s.is_primary_source && s.trust_level === "official").map((source) => <option key={source.id} value={source.id}>{source.title}</option>)}</select></label>
              <button className="tax-search-button" type="submit" disabled={!sources.some((s) => s.is_active && s.is_primary_source && s.trust_level === "official")}>ثبت پیش‌نویس سند</button>
            </form>
          </section>

          <section className="business-section">
            <div className="business-section-heading"><div><h2>۳. ایجاد نسخه و ورود مواد قانونی</h2><p>برای هر نسخه، تاریخ اعتبار و SHA-256 فایل منبع ثبت می‌شود. مواد فقط تا پیش از تأیید قابل افزودن هستند.</p></div></div>
            <form action={createTaxLegalVersionAction} className="tax-admin-form">
              <label>سند<select name="documentId" required defaultValue=""><option value="" disabled>انتخاب سند</option>{documents.filter((d) => d.lifecycle_status === "draft" || d.lifecycle_status === "under_review" || d.lifecycle_status === "published").map((doc) => <option key={doc.id} value={doc.id}>{doc.title} · {statusLabels[doc.lifecycle_status]}</option>)}</select></label>
              <label>شماره نسخه<input name="versionNumber" type="number" min="1" max="9999" required defaultValue="1" /></label>
              <label>شروع اعتبار<input name="validFrom" type="date" required /></label>
              <label>پایان اعتبار (اختیاری)<input name="validUntil" type="date" /></label>
              <label>منبع رسمی نسخه<select name="sourceId" required defaultValue=""><option value="" disabled>انتخاب منبع</option>{sources.filter((s) => s.is_active && s.is_primary_source && s.trust_level === "official").map((source) => <option key={source.id} value={source.id}>{source.title}</option>)}</select></label>
              <label>نسخه قبلی برای جایگزینی (اختیاری)<select name="supersedesVersionId" defaultValue=""><option value="">بدون نسخه قبلی</option>{versions.filter((v) => v.published_at).map((version) => <option key={version.id} value={version.id}>{documentById.get(version.document_id)?.title ?? version.document_id} · نسخه {version.version_number}</option>)}</select></label>
              <label className="tax-admin-wide">نشانی دقیق فایل یا متن رسمی<input name="sourceUrl" type="url" required placeholder="https://..." /></label>
              <label className="tax-admin-wide">SHA-256 فایل منبع<input name="sourceChecksum" required minLength={64} maxLength={64} pattern="[a-fA-F0-9]{64}" placeholder="۶۴ رقم هگزادسیمال" /></label>
              <button className="tax-search-button" type="submit">ایجاد نسخه پیش‌نویس</button>
            </form>

            <form action={addTaxLegalProvisionAction} className="tax-admin-form tax-admin-provision-form">
              <label>نسخه پیش‌نویس<select name="versionId" required defaultValue=""><option value="" disabled>انتخاب نسخه</option>{versions.filter((v) => v.review_status === "pending" && !v.published_at).map((version) => <option key={version.id} value={version.id}>{documentById.get(version.document_id)?.title ?? version.document_id} · نسخه {version.version_number}</option>)}</select></label>
              <label>نوع ساختار<select name="provisionKind" defaultValue="article"><option value="chapter">فصل</option><option value="section">بخش</option><option value="article">ماده</option><option value="paragraph">بند</option><option value="note">تبصره</option><option value="clause">جزء</option><option value="annex">پیوست</option></select></label>
              <label>شماره ماده/بند<input name="provisionNumber" required maxLength={80} /></label>
              <label>عنوان (اختیاری)<input name="heading" maxLength={500} /></label>
              <label>شناسه والد (اختیاری)<input name="parentProvisionId" placeholder="UUID ماده یا فصل والد" /></label>
              <label>ترتیب نمایش<input name="displayOrder" type="number" min="0" defaultValue="0" /></label>
              <label className="tax-admin-wide">متن رسمی بدون بازنویسی<textarea name="officialText" required maxLength={100000} rows={7} /></label>
              <label className="tax-admin-wide">متن نرمال‌شده برای جست‌وجو (اختیاری)<textarea name="normalizedText" maxLength={100000} rows={4} /></label>
              <button className="tax-search-button" type="submit">افزودن ماده به نسخه</button>
            </form>
          </section>

          <section className="business-section">
            <div className="business-section-heading"><div><h2>۴. بازبینی مستقل و انتشار</h2><p>ثبت‌کننده نمی‌تواند نسخه خودش را تأیید کند. نسخه تأییدشده تا زمان انتشار برای کاربران عادی مخفی می‌ماند.</p></div></div>
            <div className="tax-admin-list">
              {documents.map((document) => {
                const docVersions = versions.filter((version) => version.document_id === document.id);
                return (
                  <article className="tax-admin-document" key={document.id}>
                    <div className="tax-admin-document-heading">
                      <div><span className="section-kicker">{typeLabels[document.document_type] ?? "سند حقوقی"}</span><h3>{document.title}</h3><small>{document.canonical_identifier} · {statusLabels[document.lifecycle_status]}</small></div>
                      <code>{document.id}</code>
                    </div>
                    <p className="overview-footnote">منبع: {sourceById.get(document.source_id)?.title ?? "نامشخص"}</p>
                    {(document.lifecycle_status === "draft" || document.lifecycle_status === "published") && docVersions.some((v) => v.review_status === "pending") ? <form action={submitTaxLegalDocumentAction}><input type="hidden" name="documentId" value={document.id} /><button className="tax-admin-secondary" type="submit">ارسال سند برای بازبینی</button></form> : null}
                    {docVersions.map((version) => (
                      <div className="tax-admin-version" key={version.id}>
                        <div><strong>نسخه {version.version_number.toLocaleString("fa-IR")} · {statusLabels[version.review_status]}</strong><small>اعتبار از {new Date(version.valid_from + "T00:00:00").toLocaleDateString("fa-IR")} {version.valid_until ? "تا " + new Date(version.valid_until + "T00:00:00").toLocaleDateString("fa-IR") : "به بعد"} · {version.published_at ? "منتشرشده" : "منتشرنشده"}</small><a href={version.source_url} target="_blank" rel="noopener noreferrer">بازکردن منبع نسخه ↗</a><code>{version.id}</code></div>
                        {(document.lifecycle_status === "under_review" || document.lifecycle_status === "published") && version.review_status === "pending" ? (
                          <form action={reviewTaxLegalVersionAction} className="tax-admin-inline-form">
                            <input type="hidden" name="versionId" value={version.id} />
                            <input name="notes" maxLength={3000} placeholder="یادداشت بازبین (اختیاری)" />
                            <button className="tax-admin-secondary" name="decision" value="approved" type="submit">تأیید</button>
                            <button className="tax-admin-danger" name="decision" value="returned" type="submit">بازگشت برای اصلاح</button>
                            <button className="tax-admin-danger" name="decision" value="rejected" type="submit">رد نسخه</button>
                          </form>
                        ) : null}
                        {(document.lifecycle_status === "under_review" || document.lifecycle_status === "published") && version.review_status === "verified" && !version.published_at ? (
                          <form action={publishTaxLegalVersionAction}><input type="hidden" name="versionId" value={version.id} /><button className="tax-search-button" type="submit">انتشار نسخه تأییدشده</button></form>
                        ) : null}
                      </div>
                    ))}
                  </article>
                );
              })}
              {!documents.length ? <p className="overview-footnote">هنوز سندی در صف مدیریت وجود ندارد.</p> : null}
            </div>
          </section>
        </>
      )}

      <p className="overview-footnote">فعال‌سازی دسترسی مدیر مرکزی از طریق app_metadata مدیریت‌شده در Supabase Auth انجام می‌شود؛ نقش مدیر کسب‌وکار به‌تنهایی دسترسی انتشار قوانین ایجاد نمی‌کند.</p>
    </main>
  );
}
