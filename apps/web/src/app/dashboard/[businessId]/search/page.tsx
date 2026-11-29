import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "../workspace-navigation";
import { GlobalSearchPanel } from "./global-search-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "جست‌وجوی سراسری" };

export default async function GlobalSearchPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");

  const { data: business, error } = await supabase
    .from("businesses").select("id,name").eq("id", businessId).maybeSingle();
  if (error || !business) notFound();

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="brand" href="/dashboard"><span className="brand-mark">ک</span><span>کسبمن</span></Link>
        <form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form>
      </header>
      <WorkspaceNavigation businessId={businessId} active="search" />
      <section className="dashboard-heading">
        <span className="section-kicker">GLOBAL SEARCH</span>
        <h1>جست‌وجوی سراسری {business.name}</h1>
        <p>جست‌وجوی یکپارچه در مشتریان، تیکت‌ها، کالاها و فاکتورها</p>
        <div className="dashboard-shortcuts"><Link className="back-link" href={`/dashboard/${businessId}`}>بازگشت به نمای کلی</Link></div>
      </section>
      <GlobalSearchPanel businessId={businessId} />
    </main>
  );
}
