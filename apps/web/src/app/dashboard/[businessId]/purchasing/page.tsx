import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "../workspace-navigation";
import { PurchasingPanel } from "./purchasing-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "تأمین‌کنندگان و خرید" };

export default async function BusinessPurchasingPage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");

  const { data: business, error: businessError } = await supabase.from("businesses")
    .select("id,name").eq("id", businessId).maybeSingle();
  if (businessError || !business) notFound();

  const { data: assignments } = await supabase.from("member_role_assignments")
    .select("role_id").eq("business_id", businessId).eq("user_id", auth.user.id).eq("status", "active");
  const roleIds = [...new Set((assignments ?? []).map(item => item.role_id))];
  const { data: rolePermissions } = roleIds.length
    ? await supabase.from("role_permissions").select("permission_key")
      .eq("business_id", businessId).in("role_id", roleIds)
    : { data: [] as { permission_key: string }[] };
  const permissions = new Set((rolePermissions ?? []).map(item => item.permission_key));
  const canReadSuppliers = permissions.has("suppliers.read");
  const canManageSuppliers = permissions.has("suppliers.manage");
  const canReadOrders = permissions.has("purchasing.orders.read");
  const canManageOrders = permissions.has("purchasing.orders.manage");
  const canReceive = permissions.has("purchasing.receive") && permissions.has("inventory.stock.manage");

  const [suppliersResult, branchesResult, warehousesResult, productsResult, ordersResult] = await Promise.all([
    canReadSuppliers
      ? supabase.from("suppliers").select("id,name,phone,email,status").eq("business_id", businessId).order("name").limit(500)
      : Promise.resolve({ data: [], error: null }),
    canManageOrders || canReadOrders
      ? supabase.from("branches").select("id,name").eq("business_id", businessId).eq("status", "active").order("name")
      : Promise.resolve({ data: [], error: null }),
    canManageOrders || canReceive
      ? supabase.from("warehouses").select("id,branch_id,name,status").eq("business_id", businessId).order("name")
      : Promise.resolve({ data: [], error: null }),
    canManageOrders
      ? supabase.from("products").select("id,name,sku,purchase_price,product_type").eq("business_id", businessId).eq("status", "active").eq("product_type", "goods").order("name").limit(500)
      : Promise.resolve({ data: [], error: null }),
    canReadOrders
      ? supabase.from("purchase_orders").select("id,branch_id,warehouse_id,supplier_id,order_number,status,order_date,expected_at,subtotal,notes,created_at,received_at").eq("business_id", businessId).order("created_at", { ascending: false }).limit(200)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const orderIds = (ordersResult.data ?? []).map(order => order.id);
  const [itemsResult, receiptsResult] = orderIds.length ? await Promise.all([
    supabase.from("purchase_order_items").select("id,purchase_order_id,product_id,product_name_snapshot,sku_snapshot,quantity,unit_cost,line_total,received_quantity")
      .eq("business_id", businessId).in("purchase_order_id", orderIds).order("created_at"),
    supabase.from("purchase_receipts").select("id,purchase_order_id,received_at,note")
      .eq("business_id", businessId).in("purchase_order_id", orderIds).order("received_at", { ascending: false }),
  ]) : [
    { data: [] as { id: string; purchase_order_id: string; product_id: string; product_name_snapshot: string; sku_snapshot: string | null; quantity: number; unit_cost: number; line_total: number; received_quantity: number }[], error: null },
    { data: [] as { id: string; purchase_order_id: string; received_at: string; note: string | null }[], error: null },
  ];

  const queryResults = [suppliersResult, branchesResult, warehousesResult, productsResult, ordersResult, itemsResult, receiptsResult];
  const missingSchema = queryResults.some(result => result.error?.code === "42P01" || result.error?.code === "PGRST205");
  const unexpected = queryResults.find(result => result.error && result.error.code !== "42P01" && result.error.code !== "PGRST205");
  if (unexpected) throw new Error("دریافت اطلاعات تأمین‌کنندگان و خرید انجام نشد.");

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="brand" href="/dashboard"><span className="brand-mark">ک</span><span>کسبمن</span></Link>
        <form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form>
      </header>
      <WorkspaceNavigation businessId={businessId} active="purchasing" />
      <section className="dashboard-heading">
        <span className="section-kicker">SUPPLIERS & PROCUREMENT</span>
        <h1>تأمین‌کنندگان و خرید {business.name}</h1>
        <p>مدیریت تأمین‌کنندگان، سفارش خرید و دریافت مرحله‌ای کالا در انبار</p>
        <div className="dashboard-shortcuts">
          <Link className="back-link" href={`/dashboard/${businessId}`}>بازگشت به فضای کاری</Link>
          <Link className="back-link" href={`/dashboard/${businessId}/inventory`}>مشاهده انبار</Link>
          <Link className="back-link" href={`/dashboard/${businessId}/products`}>کالاها و خدمات</Link>
        </div>
      </section>
      {missingSchema ? <p className="form-message error" role="alert">ساختار تأمین‌کنندگان و خرید در این محیط هنوز نصب نشده است؛ migrationها فقط در مخزن آماده بررسی هستند و روی دیتابیس اصلی اجرا نشده‌اند.</p> : null}
      <PurchasingPanel
        businessId={businessId}
        suppliers={suppliersResult.data ?? []}
        branches={branchesResult.data ?? []}
        warehouses={warehousesResult.data ?? []}
        products={productsResult.data ?? []}
        orders={ordersResult.data ?? []}
        items={itemsResult.data ?? []}
        receipts={receiptsResult.data ?? []}
        canReadSuppliers={canReadSuppliers && !missingSchema}
        canManageSuppliers={canManageSuppliers && !missingSchema}
        canReadOrders={canReadOrders && !missingSchema}
        canManageOrders={canManageOrders && !missingSchema}
        canReceive={canReceive && !missingSchema}
      />
    </main>
  );
}
