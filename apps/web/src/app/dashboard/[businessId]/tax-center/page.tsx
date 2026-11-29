import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "../workspace-navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "مرکز قوانین و مقررات مالیاتی" };

const lawCollections = [
  {
    number: "۰۱",
    title: "قانون مالیات‌های مستقیم",
    description: "مواد قانونی، تبصره‌ها، معافیت‌ها، نرخ‌ها، جرائم و اصلاحیه‌ها؛ با تفکیک سال عملکرد و تاریخ لازم‌الاجرا شدن.",
    topics: ["اشخاص و درآمد مشمول مالیات", "هزینه‌های قابل قبول و استهلاک", "مالیات حقوق و تکالیف کارفرما", "اظهارنامه، رسیدگی و جرائم"],
  },
  {
    number: "۰۲",
    title: "قانون مالیات بر ارزش افزوده",
    description: "مأخذ و نرخ، عرضه و واردات، معافیت‌ها، اعتبار مالیاتی، دوره‌های مالیاتی و تکالیف مؤدی.",
    topics: ["کالاها و خدمات مشمول یا معاف", "اعتبار مالیاتی خرید", "دوره و اظهارنامه مالیاتی", "جرائم و استرداد"],
  },
  {
    number: "۰۳",
    title: "قانون پایانه‌های فروشگاهی و سامانه مؤدیان",
    description: "تکالیف اشخاص، صورتحساب الکترونیکی، حافظه مالیاتی، کارپوشه، اصلاح و ابطال صورتحساب.",
    topics: ["انواع صورتحساب", "ارسال و واکنش خریدار", "اصلاح و ابطال", "تکالیف و جرائم"],
  },
];

const officialSources = [
  {
    title: "سازمان امور مالیاتی کشور",
    description: "مرجع رسمی اطلاعیه‌ها، بخشنامه‌ها، دستورالعمل‌ها و اخبار مالیاتی.",
    href: "https://www.intamedia.ir/",
    label: "ورود به پایگاه سازمان",
  },
  {
    title: "سامانه ملی قوانین و مقررات",
    description: "برای بررسی متن و وضعیت اعتبار قوانین و مقررات منتشرشده.",
    href: "https://qavanin.ir/",
    label: "ورود به سامانه قوانین",
  },
];

export default async function TaxCenterPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");

  const { data: business, error } = await supabase
    .from("businesses")
    .select("id,name")
    .eq("id", businessId)
    .maybeSingle();
  if (error || !business) notFound();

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
        <p>مرجع یکپارچه مطالعه قوانین، پیگیری اصلاحیه‌ها و آماده‌سازی کنترل‌های مالیاتی {business.name}</p>
        <div className="dashboard-shortcuts">
          <Link className="back-link" href={`/dashboard/${businessId}/accounting`}>بازگشت به حسابداری</Link>
        </div>
      </section>

      <section className="business-section">
        <div className="business-section-heading">
          <div><h2>مجموعه قوانین اصلی</h2><p>ساختار محتوایی مرکز بر اساس سه محور اصلی مالیات ایران</p></div>
        </div>
        <div className="overview-module-grid">
          {lawCollections.map((law) => (
            <article className="overview-module" key={law.number}>
              <span className="overview-module-number">{law.number}</span>
              <h3>{law.title}</h3>
              <p>{law.description}</p>
              <ul className="tax-topic-list">
                {law.topics.map((topic) => <li key={topic}>{topic}</li>)}
              </ul>
              <span className="overview-module-link">محتوای نسخه‌بندی‌شده در مرحله پیاده‌سازی</span>
            </article>
          ))}
        </div>
      </section>

      <section className="business-section">
        <div className="business-section-heading">
          <div><h2>منابع رسمی و قابل استناد</h2><p>نسخه نهایی هر ماده و مقرره باید به منبع اصلی و تاریخ اعتبار آن متصل باشد.</p></div>
        </div>
        <div className="overview-module-grid">
          {officialSources.map((source) => (
            <article className="overview-module" key={source.href}>
              <h3>{source.title}</h3>
              <p>{source.description}</p>
              <a className="overview-module-link" href={source.href} target="_blank" rel="noopener noreferrer">{source.label} ↗</a>
            </article>
          ))}
        </div>
      </section>

      <section className="business-section">
        <div className="business-section-heading">
          <div><h2>وضعیت آماده‌سازی مرکز</h2><p>برای جلوگیری از ارائه اطلاعات مالیاتی نادرست، محتوای حقوقی تا زمان راستی‌آزمایی منتشر نمی‌شود.</p></div>
        </div>
        <div className="team-card">
          <p className="form-message notice" role="status">ساختار اولیه مرکز در رابط وب ایجاد شده است؛ پایگاه نسخه‌دار قوانین، متن مواد، جست‌وجو و موتور تطبیق هنوز به دیتابیس متصل نشده‌اند.</p>
          <ul className="tax-topic-list">
            <li>هر سند با مرجع صادرکننده، شماره، تاریخ تصویب و تاریخ ابلاغ نگهداری می‌شود.</li>
            <li>تاریخ شروع و پایان اعتبار هر نسخه جداگانه ثبت می‌شود.</li>
            <li>اصلاحیه‌ها به نسخه قبلی پیوند می‌خورند و سابقه حذف یا جایگزینی حفظ می‌شود.</li>
            <li>فقط محتوای بررسی‌شده و تأییدشده برای کاربران به‌عنوان متن معتبر نمایش داده می‌شود.</li>
            <li>توضیح ساده و محتوای آموزشی از متن رسمی قانون جدا و با برچسب مشخص ارائه می‌شود.</li>
          </ul>
        </div>
      </section>

      <p className="overview-footnote">این صفحه در حال حاضر فهرست ساختاری و منابع مرجع را نشان می‌دهد و جایگزین متن رسمی قانون یا مشاوره تخصصی مالیاتی نیست.</p>
    </main>
  );
}
