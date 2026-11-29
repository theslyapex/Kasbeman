import Link from "next/link";
import { WorkspaceNavigation } from "./workspace-navigation";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const metadata = { title: "نمای کلی کسب‌وکار" };

type CountResult = { count: number | null; error: { code?: string } | null };

async function safeCount(query: PromiseLike<CountResult>) {
  const result = await query;
  if (result.error && result.error.code !== "42P01" && result.error.code !== "PGRST205") {
    throw new Error("دریافت آمار فضای کاری انجام نشد.");
  }
  return result.count ?? 0;
}

export default async function BusinessOverviewPage({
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
    .select("id,name,slug,created_at")
    .eq("id", businessId)
    .maybeSingle();
  if (error || !business) notFound();

  const [customers, tickets, members, branches, products, stockRows, sales] = await Promise.all([
    safeCount(supabase.from("customers").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("status", "active")),
    safeCount(supabase.from("tickets").select("id", { count: "exact", head: true }).eq("business_id", businessId).is("archived_at", null)),
    safeCount(supabase.from("business_members").select("user_id", { count: "exact", head: true }).eq("business_id", businessId).eq("status", "active")),
    safeCount(supabase.from("branches").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("status", "active")),
    safeCount(supabase.from("products").select("id", { count: "exact", head: true }).eq("business_id", businessId).eq("status", "active")),
    safeCount(supabase.from("stock_balances").select("product_id", { count: "exact", head: true }).eq("business_id", businessId)),
    safeCount(supabase.from("sales").select("id", { count: "exact", head: true }).eq("business_id", businessId)),
  ]);

  const modules = [
    { href: `/dashboard/${businessId}/customers`, number: "۰۱", title: "مدیریت مشتریان", description: "پرونده مشتریان، اطلاعات تماس و آرشیو", value: customers.toLocaleString("fa-IR"), unit: "مشتری فعال" },
    { href: `/dashboard/${businessId}/tickets`, number: "۰۲", title: "مرکز تیکت", description: "درخواست‌ها، پیگیری‌ها و گفتگوها", value: tickets.toLocaleString("fa-IR"), unit: "تیکت ثبت‌شده" },
    { href: `/dashboard/${businessId}/members`, number: "۰۳", title: "اعضا و دسترسی‌ها", description: "دعوت همکاران، نقش‌ها و مجوزها", value: members.toLocaleString("fa-IR"), unit: "عضو فعال" },
    { href: `/dashboard/${businessId}/products`, number: "۰۴", title: "کالاها و خدمات", description: "کاتالوگ کالا، خدمات و قیمت‌های پایه", value: products.toLocaleString("fa-IR"), unit: "قلم فعال" },
    { href: `/dashboard/${businessId}/inventory`, number: "۰۵", title: "انبار و موجودی", description: "مانده انبارها، ورود، خروج و انتقال کالا", value: stockRows.toLocaleString("fa-IR"), unit: "ردیف موجودی" },
    { href: `/dashboard/${businessId}/sales`, number: "۰۶", title: "فروش و فاکتورها", description: "صدور فاکتور، ثبت اقلام و تأیید فروش", value: sales.toLocaleString("fa-IR"), unit: "فاکتور" },
    { href: `/dashboard/${businessId}/reports`, number: "۰۷", title: "گزارش‌های مدیریتی", description: "تحلیل فروش، دریافت‌ها و گردش انبار", value: "گزارش", unit: "عملکرد کسب‌وکار" },
    { href: `/dashboard/${businessId}/accounting`, number: "۰۸", title: "حسابداری و دفتر اسناد", description: "کدینگ حساب‌ها، اسناد دوطرفه و گردش حساب", value: "دفتر کل", unit: "حسابداری" },
    { href: `/dashboard/${businessId}/tax-center`, number: "۰۹", title: "مرکز قوانین مالیاتی", description: "قوانین مالیات‌های مستقیم، ارزش افزوده و سامانه مؤدیان", value: "مرجع قوانین", unit: "مالیات و انطباق" },
  ];

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="brand" href="/dashboard" aria-label="بازگشت به فهرست کسب‌وکارها">
          <span className="brand-mark">ک</span><span>کسبمن</span>
        </Link>
        <div className="dashboard-topbar-actions">
          <Link className="back-link" href="/dashboard">همه کسب‌وکارها</Link>
          <form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form>
        </div>
      </header>

      <WorkspaceNavigation businessId={businessId} active="overview" />
      <section className="dashboard-heading">
        <span className="section-kicker">BUSINESS OVERVIEW</span>
        <h1>{business.name}</h1>
        <p>نمای کلی فضای کاری و دسترسی سریع به ابزارهای مدیریت کسب‌وکار</p>
        <span className="business-slug" dir="ltr">{business.slug}</span>
      </section>

      <section className="overview-stats" aria-label="آمار فضای کاری">
        <article className="overview-stat"><span>اعضای فعال</span><strong>{members.toLocaleString("fa-IR")}</strong><small>همکاران این فضای کاری</small></article>
        <article className="overview-stat"><span>شعب فعال</span><strong>{branches.toLocaleString("fa-IR")}</strong><small>مکان‌ها و واحدهای کسب‌وکار</small></article>
        <article className="overview-stat"><span>مشتریان فعال</span><strong>{customers.toLocaleString("fa-IR")}</strong><small>پرونده‌های مشتریان</small></article>
        <article className="overview-stat"><span>تیکت‌ها</span><strong>{tickets.toLocaleString("fa-IR")}</strong><small>درخواست‌های ثبت‌شده</small></article>
      </section>

      <section className="overview-quick-actions" aria-labelledby="quick-actions-title">
        <div className="overview-quick-actions-heading">
          <div><span className="section-kicker">QUICK ACTIONS</span><h2 id="quick-actions-title">دسترسی سریع</h2><p>کارهای پرتکرار را مستقیم از نمای کلی شروع کن.</p></div>
        </div>
        <div className="overview-quick-actions-grid">
          <Link href={`/dashboard/${businessId}/customers`}><span className="quick-action-icon" aria-hidden="true">＋</span><span><strong>ثبت مشتری</strong><small>ایجاد پرونده مشتری جدید</small></span><span className="quick-action-arrow" aria-hidden="true">←</span></Link>
          <Link href={`/dashboard/${businessId}/tickets`}><span className="quick-action-icon" aria-hidden="true">◎</span><span><strong>پیگیری درخواست</strong><small>مدیریت تیکت‌ها و گفتگوها</small></span><span className="quick-action-arrow" aria-hidden="true">←</span></Link>
          <Link href={`/dashboard/${businessId}/sales`}><span className="quick-action-icon" aria-hidden="true">↗</span><span><strong>ثبت فروش</strong><small>ساخت فاکتور جدید</small></span><span className="quick-action-arrow" aria-hidden="true">←</span></Link>
          <Link href={`/dashboard/${businessId}/inventory`}><span className="quick-action-icon" aria-hidden="true">▦</span><span><strong>بررسی موجودی</strong><small>مشاهده انبارها و گردش کالا</small></span><span className="quick-action-arrow" aria-hidden="true">←</span></Link>
        </div>
      </section>

      <section className="business-section">
        <div className="business-section-heading">
          <div><h2>ابزارهای فضای کاری</h2><p>ماژول‌های فعال نسخه فعلی کسبمن</p></div>
        </div>
        <div className="overview-module-grid">
          {modules.map((module) => (
            <Link className="overview-module" href={module.href} key={module.href}>
              <span className="overview-module-number">{module.number}</span>
              <h3>{module.title}</h3>
              <p>{module.description}</p>
              <div className="overview-module-footer"><strong>{module.value}</strong><span>{module.unit}</span></div>
              <span className="overview-module-link">ورود به بخش ←</span>
            </Link>
          ))}
        </div>
      </section>
      <p className="overview-footnote">امکانات تخصصی و ماژول‌های بیشتر به‌صورت مرحله‌ای به این فضای کاری اضافه می‌شوند.</p>
    </main>
  );
}
