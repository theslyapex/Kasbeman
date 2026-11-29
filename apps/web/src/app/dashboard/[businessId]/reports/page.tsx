import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "../workspace-navigation";
import { ReportsPanel } from "./reports-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "گزارش‌های مدیریتی" };

type SearchParams = { from?: string; to?: string };
const isoDate = (value: string | undefined) => {
  if (!value || value.length !== 10 || value[4] !== "-" || value[7] !== "-") return null;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? null : value;
};

export default async function BusinessReportsPage({
  params, searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { businessId } = await params;
  const filters = await searchParams;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const firstDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10);
  const from = isoDate(filters.from) ?? firstDay;
  const to = isoDate(filters.to) ?? today;
  const rangeValid = from <= to;
  const start = rangeValid ? from : firstDay;
  const end = rangeValid ? to : today;
  const startAt = start + "T00:00:00.000Z";
  const endExclusive = new Date(new Date(end + "T00:00:00.000Z").getTime() + 86400000).toISOString();

  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");
  const { data: business, error: businessError } = await supabase.from("businesses")
    .select("id,name").eq("id", businessId).maybeSingle();
  if (businessError || !business) notFound();

  const { data: assignments } = await supabase.from("member_role_assignments")
    .select("role_id").eq("business_id", businessId).eq("user_id", auth.user.id).eq("status", "active");
  const roleIds = [...new Set((assignments ?? []).map(row => row.role_id))];
  const { data: rolePermissions } = roleIds.length
    ? await supabase.from("role_permissions").select("permission_key").eq("business_id", businessId).in("role_id", roleIds)
    : { data: [] as { permission_key: string }[] };
  const permissions = new Set((rolePermissions ?? []).map(row => row.permission_key));
  const canAccess = permissions.has("reports.read");
  const canSales = permissions.has("sales.invoices.read");
  const canFinance = permissions.has("finance.payments.read") || permissions.has("finance.payments.manage");
  const canCosts = permissions.has("finance.costs.read");
  const canInventory = permissions.has("inventory.stock.read");
  const canExport = permissions.has("reports.export");

  let sales: Array<{id:string;sale_number:string;branch_id:string;warehouse_id:string;status:string;subtotal:number;discount_total:number;tax_total:number;grand_total:number;created_at:string}> = [];
  let items: Array<{id:string;sale_id:string;product_name_snapshot:string;quantity:number;unit_price:number;discount_amount:number;tax_amount:number;line_total:number}> = [];
  let costSnapshots: Array<{sale_item_id:string;unit_cost:number}> = [];
  let receipts: Array<{id:string;sale_id:string;amount:number;received_at:string}> = [];
  let balances: Array<{sale_id:string;balance_due:number}> = [];
  let reversals: Array<{receipt_id:string;amount:number;reversed_at:string}> = [];
  let branches: Array<{id:string;name:string}> = [];
  let warehouses: Array<{id:string;name:string;branch_id:string}> = [];
  let movements: Array<{movement_type:string;quantity:number;from_branch_id:string|null;from_warehouse_id:string|null;to_branch_id:string|null;to_warehouse_id:string|null;created_at:string}> = [];
  let previousSales: Array<{id:string;grand_total:number;tax_total:number;status:string}> = [];
  let previousItems: Array<{id:string;sale_id:string;quantity:number;unit_price:number;discount_amount:number}> = [];
  let previousCosts: Array<{sale_item_id:string;unit_cost:number}> = [];
  const periodDays = Math.max(1, Math.round((new Date(endExclusive).getTime() - new Date(startAt).getTime()) / 86400000));
  const previousEnd = startAt;
  const previousStart = new Date(new Date(startAt).getTime() - periodDays * 86400000).toISOString();

  let dataError = false;
  let missingSchema = false;

  if (canSales) {
    const [salesResult, branchResult, warehouseResult] = await Promise.all([
      supabase.from("sales").select("id,sale_number,branch_id,warehouse_id,status,subtotal,discount_total,tax_total,grand_total,created_at")
        .eq("business_id", businessId).gte("created_at", startAt).lt("created_at", endExclusive)
        .order("created_at", { ascending: false }).limit(2000),
      permissions.has("branches.read")
        ? supabase.from("branches").select("id,name").eq("business_id", businessId).limit(500)
        : Promise.resolve({ data: [] as { id: string; name: string }[], error: null }),
      permissions.has("inventory.warehouses.read")
        ? supabase.from("warehouses").select("id,name,branch_id").eq("business_id", businessId).limit(500)
        : Promise.resolve({ data: [] as { id: string; name: string; branch_id: string }[], error: null }),
    ]);
    sales = salesResult.data ?? [];
    branches = branchResult.data ?? [];
    warehouses = warehouseResult.data ?? [];
    missingSchema = [salesResult, branchResult, warehouseResult].some(x => x.error?.code === "42P01" || x.error?.code === "PGRST205");
    dataError ||= [salesResult, branchResult, warehouseResult].some(x => x.error && x.error.code !== "42P01" && x.error.code !== "PGRST205");

    const previousSalesResult = await supabase.from("sales")
      .select("id,grand_total,tax_total,status").eq("business_id", businessId)
      .gte("created_at", previousStart).lt("created_at", previousEnd)
      .order("created_at", { ascending: false }).limit(2000);
    previousSales = previousSalesResult.data ?? [];
    dataError ||= !!previousSalesResult.error && previousSalesResult.error.code !== "42P01" && previousSalesResult.error.code !== "PGRST205";
    const previousIds = previousSales.filter(s => s.status === "confirmed").map(s => s.id);
    if (previousIds.length) {
      const previousItemResult = await supabase.from("sale_items")
        .select("id,sale_id,quantity,unit_price,discount_amount")
        .eq("business_id", businessId).in("sale_id", previousIds).limit(10000);
      previousItems = previousItemResult.data ?? [];
      dataError ||= !!previousItemResult.error && previousItemResult.error.code !== "42P01" && previousItemResult.error.code !== "PGRST205";
      if (canCosts && previousItems.length) {
        const previousCostResult = await supabase.from("sale_item_cost_snapshots")
          .select("sale_item_id,unit_cost").eq("business_id", businessId)
          .in("sale_item_id", previousItems.map(item => item.id)).limit(10000);
        previousCosts = previousCostResult.data ?? [];
        dataError ||= !!previousCostResult.error && previousCostResult.error.code !== "42P01" && previousCostResult.error.code !== "PGRST205";
      }
    }
    const confirmedIds = sales.filter(s => s.status === "confirmed").map(s => s.id);
    if (confirmedIds.length && !missingSchema) {
      const itemResult = await supabase.from("sale_items")
        .select("id,sale_id,product_name_snapshot,quantity,unit_price,discount_amount,tax_amount,line_total")
        .eq("business_id", businessId).in("sale_id", confirmedIds).limit(10000);
      items = itemResult.data ?? [];
      dataError ||= !!itemResult.error && itemResult.error.code !== "42P01" && itemResult.error.code !== "PGRST205";
      if (canCosts && items.length) {
        const costResult = await supabase.from("sale_item_cost_snapshots")
          .select("sale_item_id,unit_cost").eq("business_id", businessId)
          .in("sale_item_id", items.map(item => item.id)).limit(10000);
        costSnapshots = costResult.data ?? [];
        dataError ||= !!costResult.error && costResult.error.code !== "42P01" && costResult.error.code !== "PGRST205";
      }
      if (canFinance) {
        const balanceResult = await supabase.from("customer_invoice_balance_summary")
          .select("sale_id,balance_due").eq("business_id", businessId).in("sale_id", confirmedIds).limit(2000);
        balances = balanceResult.data ?? [];
        dataError ||= !!balanceResult.error && balanceResult.error.code !== "42P01" && balanceResult.error.code !== "PGRST205";
      }
    }
  }

  if (canFinance) {
    const receiptsResult = await supabase.from("customer_receipts")
      .select("id,sale_id,amount,received_at").eq("business_id", businessId)
      .gte("received_at", startAt).lt("received_at", endExclusive)
      .order("received_at", { ascending: false }).limit(5000);
    receipts = receiptsResult.data ?? [];
    dataError ||= !!receiptsResult.error && receiptsResult.error.code !== "42P01" && receiptsResult.error.code !== "PGRST205";
    const reversalResult = await supabase.from("customer_receipt_reversals")
      .select("receipt_id,amount,reversed_at").eq("business_id", businessId)
      .gte("reversed_at", startAt).lt("reversed_at", endExclusive).limit(5000);
    reversals = reversalResult.data ?? [];
    dataError ||= !!reversalResult.error && reversalResult.error.code !== "42P01" && reversalResult.error.code !== "PGRST205";
  }

  if (canInventory) {
    const movementResult = await supabase.from("stock_movements")
      .select("movement_type,quantity,from_branch_id,from_warehouse_id,to_branch_id,to_warehouse_id,created_at")
      .eq("business_id", businessId).gte("created_at", startAt).lt("created_at", endExclusive)
      .order("created_at", { ascending: false }).limit(5000);
    movements = movementResult.data ?? [];
    dataError ||= !!movementResult.error && movementResult.error.code !== "42P01" && movementResult.error.code !== "PGRST205";
  }

  return <main className="dashboard-shell">
    <header className="dashboard-topbar">
      <Link className="brand" href="/dashboard"><span className="brand-mark">ک</span><span>کسبمن</span></Link>
      <form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form>
    </header>
    <WorkspaceNavigation businessId={businessId} active="reports" />
    <section className="dashboard-heading">
      <span className="section-kicker">BUSINESS INTELLIGENCE</span>
      <h1>گزارش‌های مدیریتی {business.name}</h1>
      <p>خلاصه فروش، دریافت‌های مالی، عملکرد شعب و گردش موجودی در بازه انتخابی</p>
      <div className="dashboard-shortcuts"><Link className="back-link" href={`/dashboard/${businessId}`}>بازگشت به نمای کلی</Link></div>
    </section>
    {!canAccess ? <p className="form-message error" role="alert">برای مشاهده گزارش‌ها، مجوز «مشاهده گزارش‌ها» لازم است.</p>
      : missingSchema ? <p className="form-message error" role="alert">ساختار فروش و انبار هنوز در این پایگاه داده نصب نشده است.</p>
      : dataError ? <p className="form-message error" role="alert">بخشی از اطلاعات گزارش دریافت نشد؛ دسترسی‌ها و وضعیت ساختار داده را بررسی کنید.</p>
      : <ReportsPanel businessId={businessId} from={start} to={end} rangeValid={rangeValid}
          canSales={canSales} canFinance={canFinance} canCosts={canCosts} canInventory={canInventory} canExport={canExport}
          sales={sales} items={items} costSnapshots={costSnapshots} previousSales={previousSales} previousItems={previousItems} previousCosts={previousCosts} receipts={receipts} reversals={reversals} balances={balances}
          branches={branches} warehouses={warehouses} movements={movements} />}
  </main>;
}
