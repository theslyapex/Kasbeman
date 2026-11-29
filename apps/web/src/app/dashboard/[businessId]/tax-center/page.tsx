import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "../workspace-navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "مرکز قوانین و مقررات مالیاتی" };

type TaxDocument = {
  id: string;
  document_type: string;
  title: string;
  issuing_authority: string;
  document_number: string | null;
  canonical_identifier: string;
  adopted_at: string | null;
  published_at: string | null;
  source_id: string;
};

type TaxVersion = {
  id: string;
  document_id: string;
  version_number: number;
  valid_from: string;
  valid_until: string | null;
  source_url: string;
  review_status: string;
  published_at: string | null;
};

type TaxProvision = {
  id: string;
  version_id: string;
  provision_kind: string;
  provision_number: string;
  heading: string | null;
  official_text: string;
};

const lawTypes: Record<string, string> = {
  direct_tax_law: "قانون مالیات‌های مستقیم",
  vat_law: "قانون مالیات بر ارزش افزوده",
  taxpayer_system_law: "قانون پایانه‌های فروشگاهی و سامانه مؤدیان",
  annual_budget: "قانون بودجه سنواتی",
  bylaw: "آیین‌نامه",
  circular: "بخشنامه",
  directive: "دستورالعمل",
  resolution: "تصویب‌نامه",
  ruling: "رأی یا نظر لازم‌الاتباع",
  other: "سند مالیاتی",
};

const missingRegistry = (error: { code?: string } | null) =>
  error?.code === "42P01" || error?.code === "PGRST205";

export default async function TaxCenterPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<{ q?: string }>;
}) {
  const [{ businessId }, search] = await Promise.all([params, searchParams]);
  const query = (search.q ?? "").trim().slice(0, 80);
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("id,name")
    .eq("id", businessId)
    .maybeSingle();
  if (businessError || !business) notFound();

  const today = new Date().toISOString().slice(0, 10);
  const documentsResult = await supabase
    .from("tax_legal_documents")
    .select("id,document_type,title,issuing_authority,document_number,canonical_identifier,adopted_at,published_at,source_id")
    .eq("lifecycle_status", "published")
    .order("title")
    .limit(250);

  const registryMissing = missingRegistry(documentsResult.error);
  if (documentsResult.error && !registryMissing) {
    throw new Error("دریافت اسناد مالیاتی انجام نشد.");
  }

  const documents = (documentsResult.data ?? []) as TaxDocument[];
  const documentIds = documents.map((document) => document.id);
  const versionsResult = !registryMissing && documentIds.length
    ? await supabase
        .from("tax_legal_versions")
        .select("id,document_id,version_number,valid_from,valid_until,source_url,review_status,published_at")
        .in("document_id", documentIds)
        .eq("review_status", "verified")
        .not("published_at", "is", null)
        .lte("valid_from", today)
        .or(`valid_until.is.null,valid_until.gt.${today}`)
        .order("valid_from", { ascending: false })
        .limit(500)
    : { data: [] as TaxVersion[], error: null };

  if (versionsResult.error && !missingRegistry(versionsResult.error)) {
    throw new Error("دریافت نسخه‌های معتبر قوانین انجام نشد.");
  }

  const versions = (versionsResult.data ?? []) as TaxVersion[];
  const currentVersions = new Map<string, TaxVersion>();
  for (const version of versions) {
    if (!currentVersions.has(version.document_id)) currentVersions.set(version.document_id, version);
  }

  const currentDocumentIds = new Set(currentVersions.keys());
  const visibleDocuments = documents.filter((document) => currentDocumentIds.has(document.id));
  const provisionVersionIds = [...currentVersions.values()].map((version) => version.id);

  const provisionsResult = query && provisionVersionIds.length
    ? await supabase
        .from("tax_legal_provisions")
        .select("id,version_id,provision_kind,provision_number,heading,official_text")
        .in("version_id", provisionVersionIds)
        .ilike("official_text", `%${query.replace(/[%,]/g, " ")}%`)
        .order("display_order")
        .limit(40)
    : { data: [] as TaxProvision[], error: null };

  if (provisionsResult.error && !missingRegistry(provisionsResult.error)) {
    throw new Error("جست‌وجوی متن مواد قانونی انجام نشد.");
  }

  const provisions = (provisionsResult.data ?? []) as TaxProvision[];
  const versionById = new Map(versions.map((version) => [version.id, version]));
  const documentById = new Map(documents.map((document) => [document.id, document]));
  const matchingDocumentIds = new Set(
    provisions
      .map((provision) => versionById.get(provision.version_id)?.document_id)
      .filter((id): id is string => Boolean(id)),
  );
  const displayedDocuments = query
    ? visibleDocuments.filter((document) =>
        document.title.toLocaleLowerCase("fa").includes(query.toLocaleLowerCase("fa")) ||
        matchingDocumentIds.has(document.id),
      )
    : visibleDocuments;

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="brand" href="/dashboard"><span className="brand-mark">ک</span><span>کسبمن</span></Link>
        <form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form>
      </header>

      <WorkspaceNavigation businessId={businessId} active="tax-center" />

      <section className="dashboard-heading">
        <span className="section-kicker">TAX LAW & COMPLIANCE CENTER</span>
        <h1>مرکز قوانین و مقررات مالیاتی</h1>
        <p>کتابخانهٔ نسخه‌بندی‌شدهٔ قوانین و مقررات مالیاتی برای {business.name}</p>
        <div className="dashboard-shortcuts">
          <Link className="back-link" href={`/dashboard/${businessId}/accounting`}>بازگشت به حسابداری</Link>
        </div>
      </section>

      <section className="business-section">
        <div className="business-section-heading">
          <div><h2>جست‌وجو در متن قوانین</h2><p>عبارت، شماره ماده یا موضوع موردنظر را جست‌وجو کن.</p></div>
        </div>
        <form className="tax-search-form" method="get">
          <input
            aria-label="جست‌وجو در قوانین مالیاتی"
            name="q"
            type="search"
            defaultValue={query}
            maxLength={80}
            placeholder="مثلاً ماده ۱۶۹، اعتبار مالیاتی، صورتحساب الکترونیکی"
          />
          <button className="tax-search-button" type="submit">جست‌وجو</button>
          {query ? <Link className="back-link" href={`/dashboard/${businessId}/tax-center`}>پاک‌کردن جست‌وجو</Link> : null}
        </form>
      </section>

      {registryMissing ? (
        <section className="business-section">
          <div className="team-card">
            <p className="form-message notice" role="status">ساختار پایگاه قوانین هنوز روی محیط فعلی نصب نشده است. migration و آزمون‌های آن در مخزن آماده‌اند؛ هیچ تغییری روی دیتابیس عملیاتی اجرا نشده است.</p>
          </div>
        </section>
      ) : (
        <>
          <section className="business-section">
            <div className="business-section-heading">
              <div><h2>{query ? "اسناد مرتبط با جست‌وجو" : "اسناد منتشرشده و تأییدشده"}</h2><p>فقط نسخه‌هایی نمایش داده می‌شوند که بررسی و انتشار آن‌ها ثبت شده و تاریخ اعتبارشان امروز را پوشش می‌دهد.</p></div>
              <span className="overview-count">{displayedDocuments.length.toLocaleString("fa-IR")} سند</span>
            </div>
            {displayedDocuments.length ? (
              <div className="overview-module-grid">
                {displayedDocuments.map((document) => {
                  const version = currentVersions.get(document.id);
                  if (!version) return null;
                  return (
                    <article className="overview-module" key={document.id}>
                      <span className="overview-module-number">{lawTypes[document.document_type] ?? "سند مالیاتی"}</span>
                      <h3>{document.title}</h3>
                      <p>مرجع صادرکننده: {document.issuing_authority}</p>
                      <p>شماره سند: {document.document_number ?? "ثبت نشده"}</p>
                      <p>نسخه {version.version_number.toLocaleString("fa-IR")} · شروع اعتبار: {new Date(`${version.valid_from}T00:00:00`).toLocaleDateString("fa-IR")}</p>
                      <a className="overview-module-link" href={version.source_url} target="_blank" rel="noopener noreferrer">مشاهده منبع سند ↗</a>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="team-card">
                <p className="form-message notice" role="status">
                  {query
                    ? "در نسخه‌های منتشرشده و قابل‌نمایش، نتیجه‌ای برای این عبارت پیدا نشد."
                    : "هنوز متن تأییدشده‌ای در کتابخانه بارگذاری نشده است. برای جلوگیری از نمایش متن ناقص یا قدیمی، سند تأییدنشده به کاربران نشان داده نمی‌شود."}
                </p>
              </div>
            )}
          </section>

          {query ? (
            <section className="business-section">
              <div className="business-section-heading">
                <div><h2>نتایج جست‌وجو در مواد قانونی</h2><p>متن رسمی ماده از نسخهٔ تأییدشده نمایش داده می‌شود.</p></div>
                <span className="overview-count">{provisions.length.toLocaleString("fa-IR")} نتیجه</span>
              </div>
              {provisions.length ? (
                <div className="tax-provision-results">
                  {provisions.map((provision) => {
                    const version = versionById.get(provision.version_id);
                    const document = version ? documentById.get(version.document_id) : null;
                    return (
                      <article className="team-card" key={provision.id}>
                        <span className="section-kicker">{document?.title ?? "سند مالیاتی"} · {provision.provision_kind} {provision.provision_number}</span>
                        <h3>{provision.heading || `ماده ${provision.provision_number}`}</h3>
                        <p className="tax-official-text">{provision.official_text}</p>
                        {version ? <a className="overview-module-link" href={version.source_url} target="_blank" rel="noopener noreferrer">منبع رسمی این نسخه ↗</a> : null}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="overview-footnote">برای این عبارت، ماده‌ای در متن‌های تأییدشده پیدا نشد.</p>
              )}
            </section>
          ) : null}
        </>
      )}

      <section className="business-section">
        <div className="business-section-heading">
          <div><h2>منابع مرجع</h2><p>برای هر سند، نسخهٔ منتشرشده باید به مرجع اولیه و تاریخ اعتبار متصل باشد.</p></div>
        </div>
        <div className="overview-module-grid">
          <article className="overview-module">
            <h3>اینتامدیا · سازمان امور مالیاتی</h3>
            <p>اطلاعیه‌ها، بخشنامه‌ها، دستورالعمل‌ها و مستندات اجرایی رسمی سازمان.</p>
            <a className="overview-module-link" href="https://www.intamedia.ir/" target="_blank" rel="noopener noreferrer">ورود به اینتامدیا ↗</a>
          </article>
          <article className="overview-module">
            <h3>درگاه سازمان امور مالیاتی</h3>
            <p>درگاه رسمی خدمات و اطلاع‌رسانی سازمان امور مالیاتی کشور.</p>
            <a className="overview-module-link" href="https://tax.gov.ir/" target="_blank" rel="noopener noreferrer">ورود به درگاه سازمان ↗</a>
          </article>
          <article className="overview-module">
            <h3>سامانه مؤدیان</h3>
            <p>درگاه رسمی سامانه مؤدیان؛ فقط مستندات عمومی و قابل ارجاع مبنای ثبت قرار می‌گیرند.</p>
            <a className="overview-module-link" href="https://tp.tax.gov.ir/" target="_blank" rel="noopener noreferrer">ورود به سامانه مؤدیان ↗</a>
          </article>
          <article className="overview-module">
            <h3>سامانه ملی قوانین و مقررات</h3>
            <p>برای بازیابی متن قوانین و مقررات و بررسی وضعیت اعتبار آن‌ها.</p>
            <a className="overview-module-link" href="https://qavanin.ir/" target="_blank" rel="noopener noreferrer">ورود به سامانه قوانین ↗</a>
          </article>
          <article className="overview-module">
            <h3>روزنامه رسمی جمهوری اسلامی ایران</h3>
            <p>برای تطبیق متن منتشرشده، شماره و تاریخ انتشار رسمی قوانین و مقررات.</p>
            <a className="overview-module-link" href="https://rrk.ir/" target="_blank" rel="noopener noreferrer">ورود به روزنامه رسمی ↗</a>
          </article>
          <article className="overview-module">
            <h3>راهنمای اعتبار محتوا</h3>
            <p>متن رسمی، خلاصه آموزشی و تفسیر کارشناسی جداگانه نگهداری می‌شوند. نسخه‌ای که منبع اولیه و تاریخ اعتبارش تأیید نشده باشد منتشر نمی‌شود.</p>
            <p className="overview-footnote">توضیح آموزشی جایگزین متن لازم‌الاجرا یا مشاوره تخصصی مالیاتی نیست.</p>
          </article>
        </div>
      </section>

      <p className="overview-footnote">وضعیت این صفحه به داده‌های منتشرشده در رجیستری قوانین وابسته است. هیچ نرخ، معافیت یا تکلیف مالیاتی از روی حدس نمایش داده نمی‌شود.</p>
    </main>
  );
}
