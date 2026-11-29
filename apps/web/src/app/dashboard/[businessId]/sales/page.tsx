import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "../workspace-navigation";
import { SalesPanel } from "./sales-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "فروش و فاکتورها" };

export default async function BusinessSalesPage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");
  const { data: business, error } = await supabase.from("businesses").select("id,name").eq("id", businessId).maybeSingle();
  if (error || !business) notFound();

  const { data: assignments } = await supabase.from("member_role_assignments").select("role_id")
    .eq("business_id", businessId).eq("user_id", auth.user.id).eq("status", "active");
  const roleIds = [...new Set((assignments ?? []).map(x => x.role_id))];
  const { data: rolePermissions } = roleIds.length
    ? await supabase.from("role_permissions").select("permission_key").eq("business_id", businessId).in("role_id", roleIds)
    : { data: [] as { permission_key: string }[] };
  const permissions = new Set((rolePermissions ?? []).map(x => x.permission_key));
  const canReadPayments = permissions.has("finance.payments.read") || permissions.has("finance.payments.manage");
  const canManagePayments = permissions.has("finance.payments.manage");

  const [branchesResult, warehousesResult, productsResult, customersResult, salesResult] = await Promise.all([
    supabase.from("branches").select("id,name").eq("business_id", businessId).eq("status", "active").order("name"),
    supabase.from("warehouses").select("id,branch_id,name,status").eq("business_id", businessId).eq("status", "active").order("name"),
    supabase.from("products").select("id,name,sku,product_type,sale_price").eq("business_id", businessId).eq("status", "active").order("name").limit(500),
    supabase.from("customers").select("id,name").eq("business_id", businessId).eq("status", "active").order("name").limit(500),
    supabase.from("sales").select("id,sale_number,customer_id,customer_name,status,subtotal,discount_total,tax_total,grand_total,created_at").eq("business_id", businessId).order("created_at", {ascending:false}).limit(100),
  ]);
  const missingSchema = [warehousesResult, salesResult].some(x => x.error?.code === "42P01" || x.error?.code === "PGRST205");
  const saleIds = (salesResult.data ?? []).map(s => s.id);
  const [balancesResult, receiptsResult] = canReadPayments && saleIds.length ? await Promise.all([
    supabase.from("customer_invoice_balance_summary").select("sale_id,grand_total,total_received,balance_due").eq("business_id", businessId).in("sale_id", saleIds),
    supabase.from("customer_receipts").select("id,sale_id,amount,payment_method,reference,notes,received_at").eq("business_id", businessId).in("sale_id", saleIds).order("received_at", { ascending: false }),
  ]) : [{ data: [] as { sale_id: string; grand_total: number; total_received: number; balance_due: number }[], error: null }, { data: [] as { id: string; sale_id: string; amount: number; payment_method: string; reference: string | null; notes: string | null; received_at: string }[], error: null }];
  const receiptIds = (receiptsResult.data ?? []).map(r => r.id);
  const reversalsResult = canReadPayments && receiptIds.length
    ? await supabase.from("customer_receipt_reversals").select("receipt_id,reason,reversed_at").eq("business_id", businessId).in("receipt_id", receiptIds)
    : { data: [] as { receipt_id: string; reason: string; reversed_at: string }[], error: null };
  const unexpected = [branchesResult, warehousesResult, productsResult, customersResult, salesResult, balancesResult, receiptsResult, reversalsResult]
    .find(x => x.error && x.error.code !== "42P01" && x.error.code !== "PGRST205");
  if (unexpected) throw new Error("دریافت اطلاعات فروش یا دریافت‌های مالی انجام نشد.");

  return <main className="dashboard-shell">
    <header className="dashboard-topbar"><Link className="brand" href="/dashboard"><span className="brand-mark">ک</span><span>کسبمن</span></Link><form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form></header>
    <WorkspaceNavigation businessId={businessId} active="sales" />
    <section className="dashboard-heading"><span className="section-kicker">SALES & INVOICES</span><h1>فروش و فاکتورها {business.name}</h1><p>ایجاد پیش‌نویس، ثبت اقلام، تأیید فاکتور و به‌روزرسانی موجودی</p><div className="dashboard-shortcuts"><Link className="back-link" href={`/dashboard/${businessId}`}>بازگشت به نمای کلی</Link></div></section>
    {missingSchema ? <p className="form-message error" role="alert">ساختار فروش هنوز در این پایگاه داده نصب نشده است؛ migration در مخزن آماده است و روی دیتابیس اصلی اجرا نشده.</p> : null}
    <SalesPanel businessId={businessId} branches={branchesResult.data ?? []} warehouses={warehousesResult.data ?? []}
      products={productsResult.data ?? []} customers={customersResult.data ?? []} sales={salesResult.data ?? []}
      canRead={permissions.has("sales.invoices.read") && !missingSchema}
      canManage={permissions.has("sales.invoices.manage") && !missingSchema}
      canStockManage={permissions.has("inventory.stock.manage") && !missingSchema}
      canReadPayments={canReadPayments} canManagePayments={canManagePayments}
      balances={balancesResult.data ?? []} receipts={receiptsResult.data ?? []}
      reversals={reversalsResult.data ?? []} />
  </main>;
}
