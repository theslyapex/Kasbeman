import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "../workspace-navigation";
import { BusinessSettingsPanel } from "./business-settings-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "تنظیمات کسب‌وکار" };

export default async function BusinessSettingsPage({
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
    .select("id,name,slug")
    .eq("id", businessId)
    .maybeSingle();
  if (error || !business) notFound();

  const { data: assignments } = await supabase
    .from("member_role_assignments")
    .select("role_id")
    .eq("business_id", businessId)
    .eq("user_id", auth.user.id)
    .eq("status", "active");
  const roleIds = [...new Set((assignments ?? []).map(item => item.role_id))];
  const { data: rolePermissions } = roleIds.length
    ? await supabase
        .from("role_permissions")
        .select("permission_key")
        .eq("business_id", businessId)
        .in("role_id", roleIds)
    : { data: [] as { permission_key: string }[] };
  const canManage = (rolePermissions ?? []).some(
    item => item.permission_key === "business.settings.manage",
  );

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="brand" href="/dashboard">
          <span className="brand-mark">ک</span><span>کسبمن</span>
        </Link>
        <form action={signOutAction}>
          <button className="signout-button" type="submit">خروج از حساب</button>
        </form>
      </header>
      <WorkspaceNavigation businessId={businessId} active="settings" />
      <section className="dashboard-heading">
        <span className="section-kicker">BUSINESS SETTINGS</span>
        <h1>تنظیمات کسب‌وکار {business.name}</h1>
        <p>مدیریت اطلاعات عمومی و شناسه فضای کاری</p>
        <div className="dashboard-shortcuts">
          <Link className="back-link" href={`/dashboard/${businessId}`}>بازگشت به نمای کلی</Link>
        </div>
      </section>
      <BusinessSettingsPanel
        businessId={business.id}
        name={business.name}
        slug={business.slug}
        canManage={canManage}
      />
    </main>
  );
}
