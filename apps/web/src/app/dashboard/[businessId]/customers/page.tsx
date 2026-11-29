import Link from "next/link";
import { WorkspaceNavigation } from "../workspace-navigation";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CustomersPanel } from "./customers-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "مدیریت مشتریان" };

export default async function BusinessCustomersPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");

  const { data: business, error: businessError } = await supabase
    .from("businesses").select("id,name").eq("id", businessId).maybeSingle();
  if (businessError || !business) notFound();

  const [{ data: assignments }, { data: allAssignments }] = await Promise.all([
    supabase.from("member_role_assignments").select("role_id")
      .eq("business_id", businessId).eq("user_id", auth.user.id)
      .eq("status", "active").is("branch_id", null),
    supabase.from("member_role_assignments").select("role_id")
      .eq("business_id", businessId).eq("user_id", auth.user.id).eq("status", "active"),
  ]);
  const roleIds = [...new Set((assignments ?? []).map((item) => item.role_id))];
  const allRoleIds = [...new Set((allAssignments ?? []).map((item) => item.role_id))];
  const [{ data: rolePermissions }, { data: allRolePermissions }] = await Promise.all([
    roleIds.length
      ? supabase.from("role_permissions").select("permission_key").eq("business_id", businessId).in("role_id", roleIds)
      : Promise.resolve({ data: [] as { permission_key: string }[] }),
    allRoleIds.length
      ? supabase.from("role_permissions").select("permission_key").eq("business_id", businessId).in("role_id", allRoleIds)
      : Promise.resolve({ data: [] as { permission_key: string }[] }),
  ]);
  const permissions = new Set((rolePermissions ?? []).map((item) => item.permission_key));
  const allPermissions = new Set((allRolePermissions ?? []).map((item) => item.permission_key));

  const { data: customerRows, error: customersError } = await supabase
    .from("customers")
    .select("id,name,phone,email,company_name,address,notes,status")
    .eq("business_id", businessId)
    .order("name")
    .limit(500);

  const missingSchema = customersError?.code === "42P01" || customersError?.code === "PGRST205";
  if (customersError && !missingSchema) {
    throw new Error("دریافت فهرست مشتریان انجام نشد.");
  }

  const canRead = permissions.has("crm.customers.read");
  const canCreate = permissions.has("crm.customers.create");
  const canEdit = canRead && permissions.has("crm.customers.update");
  const canArchive = canEdit && permissions.has("crm.customers.delete");
  const canReadInvoices = allPermissions.has("sales.invoices.read");
  const canReadFinance = allPermissions.has("finance.payments.read") || allPermissions.has("finance.payments.manage");
  const customerIds = canRead && canReadInvoices ? (customerRows ?? []).map(customer => customer.id) : [];
  const [salesResult, balancesResult] = customerIds.length ? await Promise.all([
    supabase.from("sales").select("id,customer_id,sale_number,status,grand_total,created_at")
      .eq("business_id", businessId).in("customer_id", customerIds)
      .eq("status", "confirmed").order("created_at", { ascending: false }).limit(1000),
    canReadFinance
      ? supabase.from("customer_invoice_balance_summary").select("sale_id,customer_id,grand_total,total_received,balance_due")
          .eq("business_id", businessId).in("customer_id", customerIds)
      : Promise.resolve({ data: [] as { sale_id: string; customer_id: string; grand_total: number; total_received: number; balance_due: number }[], error: null }),
  ]) : [
    { data: [] as { id: string; customer_id: string | null; sale_number: string; status: string; grand_total: number; created_at: string }[], error: null },
    { data: [] as { sale_id: string; customer_id: string; grand_total: number; total_received: number; balance_due: number }[], error: null },
  ];
  const saleIds = (salesResult.data ?? []).map(sale => sale.id);
  const receiptsResult = canReadFinance && saleIds.length
    ? await supabase.from("customer_receipts").select("id,sale_id,amount,payment_method,reference,received_at")
        .eq("business_id", businessId).in("sale_id", saleIds).order("received_at", { ascending: false })
    : { data: [] as { id: string; sale_id: string; amount: number; payment_method: string; reference: string | null; received_at: string }[], error: null };
  const receiptIds = (receiptsResult.data ?? []).map(receipt => receipt.id);
  const reversalsResult = canReadFinance && receiptIds.length
    ? await supabase.from("customer_receipt_reversals").select("receipt_id,amount,reason,reversed_at")
        .eq("business_id", businessId).in("receipt_id", receiptIds)
    : { data: [] as { receipt_id: string; amount: number; reason: string; reversed_at: string }[], error: null };
  const financialError = [salesResult, balancesResult, receiptsResult, reversalsResult]
    .find(result => result.error && result.error.code !== "42P01" && result.error.code !== "PGRST205");
  if (financialError) throw new Error("دریافت گردش حساب مشتریان انجام نشد.");

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="brand" href="/dashboard"><span className="brand-mark">ک</span><span>کسبمن</span></Link>
        <form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form>
      </header>
      <WorkspaceNavigation businessId={businessId} active="customers" />
      <section className="dashboard-heading">
        <span className="section-kicker">CUSTOMER RELATIONSHIP MANAGEMENT</span>
        <h1>مدیریت مشتریان {business.name}</h1>
        <p>پرونده مشتریان، اطلاعات تماس و سوابق پایه ارتباط با مشتری در یک فضای یکپارچه</p>
        <div className="dashboard-shortcuts">
          <Link className="back-link" href="/dashboard">بازگشت به فضای کاری</Link>
          <Link className="back-link" href={`/dashboard/${businessId}/tickets`}>مرکز تیکت</Link>
          <Link className="back-link" href={`/dashboard/${businessId}/members`}>مدیریت اعضا</Link>
        </div>
      </section>
      {missingSchema ? (
        <p className="form-message error" role="alert">
          هسته CRM هنوز در این محیط پایگاه داده نصب نشده است. ابتدا migration مستقل CRM باید بررسی و اعمال شود.
        </p>
      ) : null}
      <CustomersPanel
        businessId={businessId}
        customers={canRead ? (customerRows ?? []) : []}
        canRead={canRead}
        canCreate={canCreate && !missingSchema}
        canEdit={canEdit}
        canArchive={canArchive}
        canReadInvoices={canReadInvoices}
        canReadFinance={canReadFinance}
        sales={salesResult.data ?? []}
        balances={balancesResult.data ?? []}
        receipts={receiptsResult.data ?? []}
        reversals={reversalsResult.data ?? []}
      />
    </main>
  );
}
