import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "../workspace-navigation";
import { InventoryPanel } from "./inventory-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "انبار و موجودی" };

export default async function BusinessInventoryPage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");
  const { data: business, error } = await supabase.from("businesses").select("id,name").eq("id", businessId).maybeSingle();
  if (error || !business) notFound();

  const { data: assignments } = await supabase.from("member_role_assignments").select("role_id")
    .eq("business_id", businessId).eq("user_id", auth.user.id).eq("status", "active").is("branch_id", null);
  const roleIds = [...new Set((assignments ?? []).map(x => x.role_id))];
  const { data: rolePermissions } = roleIds.length
    ? await supabase.from("role_permissions").select("permission_key").eq("business_id", businessId).in("role_id", roleIds)
    : { data: [] as { permission_key: string }[] };
  const permissions = new Set((rolePermissions ?? []).map(x => x.permission_key));
  const [branchesResult, warehousesResult, productsResult, balancesResult, movementsResult] = await Promise.all([
    supabase.from("branches").select("id,name").eq("business_id", businessId).eq("status", "active").order("name"),
    supabase.from("warehouses").select("id,branch_id,name,code,is_default,status").eq("business_id", businessId).order("name"),
    supabase.from("products").select("id,name,sku,unit_name").eq("business_id", businessId).eq("status", "active").eq("product_type", "goods").order("name").limit(500),
    supabase.from("stock_balances").select("warehouse_id,product_id,quantity_on_hand").eq("business_id", businessId).limit(1000),
    supabase.from("stock_movements").select("id,movement_type,quantity,note,created_at,product_id,from_warehouse_id,to_warehouse_id").eq("business_id", businessId).order("created_at", {ascending:false}).limit(30),
  ]);
  const missingSchema = [warehousesResult, balancesResult, movementsResult].some(x => x.error?.code === "42P01" || x.error?.code === "PGRST205");
  const unexpected = [branchesResult, warehousesResult, productsResult, balancesResult, movementsResult].find(x => x.error && x.error.code !== "42P01" && x.error.code !== "PGRST205");
  if (unexpected) throw new Error("دریافت اطلاعات انبار انجام نشد.");

  return <main className="dashboard-shell">
    <header className="dashboard-topbar"><Link className="brand" href="/dashboard"><span className="brand-mark">ک</span><span>کسبمن</span></Link><form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form></header>
    <WorkspaceNavigation businessId={businessId} active="inventory" />
    <section className="dashboard-heading"><span className="section-kicker">INVENTORY CONTROL</span><h1>انبار و موجودی {business.name}</h1><p>موجودی تفکیک‌شده، ورود و خروج کالا و انتقال بین انبارها</p><div className="dashboard-shortcuts"><Link className="back-link" href={`/dashboard/${businessId}`}>بازگشت به نمای کلی</Link></div></section>
    {missingSchema ? <p className="form-message error" role="alert">ساختار انبار هنوز در این پایگاه داده نصب نشده است؛ migration آماده بررسی است و روی دیتابیس اصلی اجرا نشده.</p> : null}
    <InventoryPanel businessId={businessId} branches={branchesResult.data ?? []} warehouses={warehousesResult.data ?? []}
      products={productsResult.data ?? []} balances={balancesResult.data ?? []} movements={movementsResult.data ?? []}
      canRead={permissions.has("inventory.stock.read") && !missingSchema}
      canManage={permissions.has("inventory.stock.manage") && !missingSchema}\n      canManageWarehouses={permissions.has("inventory.warehouses.manage") && !missingSchema} />
  </main>;
}
