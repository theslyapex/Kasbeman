import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "../workspace-navigation";
import { AccountingPanel } from "./accounting-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "حسابداری و دفتر اسناد" };

export default async function BusinessAccountingPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");

  const { data: business, error: businessError } = await supabase
    .from("businesses")
    .select("id,name")
    .eq("id", businessId)
    .maybeSingle();
  if (businessError || !business) notFound();

  const { data: assignments, error: assignmentsError } = await supabase
    .from("member_role_assignments")
    .select("role_id")
    .eq("business_id", businessId)
    .eq("user_id", auth.user.id)
    .eq("status", "active")
    .is("branch_id", null);
  if (assignmentsError) throw new Error("دریافت سطح دسترسی حسابداری انجام نشد.");

  const roleIds = [...new Set((assignments ?? []).map((assignment) => assignment.role_id))];
  const { data: rolePermissions, error: permissionsError } = roleIds.length
    ? await supabase.from("role_permissions").select("permission_key").eq("business_id", businessId).in("role_id", roleIds)
    : { data: [] as { permission_key: string }[], error: null };
  if (permissionsError) throw new Error("دریافت مجوزهای حسابداری انجام نشد.");

  const permissions = new Set((rolePermissions ?? []).map((permission) => permission.permission_key));
  const canReadAccounts = permissions.has("finance.accounts.read") || permissions.has("finance.accounts.manage") || permissions.has("finance.journals.manage") || permissions.has("finance.journals.post");
  const canManage = permissions.has("finance.journals.manage");
  const canPost = permissions.has("finance.journals.post");
  const canRead = permissions.has("finance.journals.read") || canManage || canPost;

  const [accountsResult, entriesResult] = await Promise.all([
    canReadAccounts
      ? supabase.from("accounting_accounts")
          .select("id,account_code,name,account_type,normal_balance")
          .eq("business_id", businessId)
          .eq("is_active", true)
          .order("account_code")
          .limit(500)
      : Promise.resolve({ data: [] as { id: string; account_code: string; name: string; account_type: string; normal_balance: string }[], error: null }),
    canRead
      ? supabase.from("accounting_journal_entries")
          .select("id,entry_number,entry_date,description,status,posted_at,created_at")
          .eq("business_id", businessId)
          .order("entry_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(100)
      : Promise.resolve({ data: [] as { id: string; entry_number: string; entry_date: string; description: string; status: "draft" | "posted"; posted_at: string | null; created_at: string }[], error: null }),
  ]);

  const missingSchema = [accountsResult, entriesResult].some((result) =>
    result.error?.code === "42P01" || result.error?.code === "PGRST205"
  );
  const trialBalanceResult = canRead
    ? await supabase.rpc("get_accounting_trial_balance", {
        p_business_id: businessId,
        p_date_from: null,
        p_date_to: null,
      })
    : { data: [] as { account_id: string; account_code: string; account_name: string; account_type: string; normal_balance: string; debit_total: string | number; credit_total: string | number; balance_debit: string | number; balance_credit: string | number }[], error: null };

  const entryIds = (entriesResult.data ?? []).map((entry) => entry.id);
  const linesResult = canRead && entryIds.length
    ? await supabase.from("accounting_journal_lines")
        .select("id,journal_entry_id,line_number,account_id,description,debit,credit")
        .eq("business_id", businessId)
        .in("journal_entry_id", entryIds)
        .order("line_number")
    : { data: [] as { id: string; journal_entry_id: string; line_number: number; account_id: string; description: string | null; debit: number; credit: number }[], error: null };

  const unexpected = [accountsResult, entriesResult, linesResult, trialBalanceResult].find((result) =>
    result.error && result.error.code !== "42P01" && result.error.code !== "PGRST205"
  );
  if (unexpected) throw new Error("دریافت اطلاعات دفتر حسابداری انجام نشد.");

  return <main className="dashboard-shell">
    <header className="dashboard-topbar">
      <Link className="brand" href="/dashboard"><span className="brand-mark">ک</span><span>کسبمن</span></Link>
      <form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form>
    </header>
    <WorkspaceNavigation businessId={businessId} active="accounting" />
    <section className="dashboard-heading">
      <span className="section-kicker">ACCOUNTING & GENERAL LEDGER</span>
      <h1>حسابداری {business.name}</h1>
      <p>کدینگ حساب‌ها، ثبت اسناد دوطرفه و دفتر گردش حساب</p>
      <div className="dashboard-shortcuts"><Link className="back-link" href={"/dashboard/" + businessId}>بازگشت به نمای کلی</Link></div>
    </section>
    {missingSchema ? <p className="form-message error" role="alert">ساختار حسابداری هنوز در پایگاه داده نصب نشده است؛ migration در مخزن آماده است و روی دیتابیس اصلی اجرا نشده.</p> : null}
    <AccountingPanel
      businessId={businessId}
      accounts={accountsResult.data ?? []}
      entries={entriesResult.data ?? []}
      lines={linesResult.data ?? []}
      trialBalance={trialBalanceResult.data ?? []}
      canRead={canRead && !missingSchema}
      canManage={canManage && !missingSchema}
      canPost={canPost && !missingSchema}
    />
  </main>;
}
