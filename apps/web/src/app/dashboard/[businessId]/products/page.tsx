import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "../workspace-navigation";
import { ProductsPanel } from "./products-panel";

export const dynamic = "force-dynamic";
export const metadata = { title: "کالاها و خدمات" };

export default async function BusinessProductsPage({ params }: { params: Promise<{ businessId: string }> }) {
  const { businessId } = await params;
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) redirect("/login");

  const { data: business, error: businessError } = await supabase.from("businesses")
    .select("id,name").eq("id", businessId).maybeSingle();
  if (businessError || !business) notFound();

  const { data: assignments } = await supabase.from("member_role_assignments")
    .select("role_id").eq("business_id", businessId).eq("user_id", auth.user.id)
    .eq("status", "active").is("branch_id", null);
  const roleIds = [...new Set((assignments ?? []).map(x => x.role_id))];
  const { data: rolePermissions } = roleIds.length
    ? await supabase.from("role_permissions").select("permission_key")
      .eq("business_id", businessId).in("role_id", roleIds)
    : { data: [] as { permission_key: string }[] };
  const permissions = new Set((rolePermissions ?? []).map(x => x.permission_key));
  const { data: products, error: productsError } = await supabase.from("products")
    .select("id,name,sku,barcode,product_type,unit_name,sale_price,purchase_price,status,description")
    .eq("business_id", businessId).order("name").limit(500);

  const missingSchema = productsError?.code === "42P01" || productsError?.code === "PGRST205";
  if (productsError && !missingSchema) throw new Error("دریافت فهرست کالاها انجام نشد.");

  return (
    <main className="dashboard-shell">
      <header className="dashboard-topbar">
        <Link className="brand" href="/dashboard"><span className="brand-mark">ک</span><span>کسبمن</span></Link>
        <form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form>
      </header>
      <WorkspaceNavigation businessId={businessId} active="products" />
      <section className="dashboard-heading">
        <span className="section-kicker">PRODUCT CATALOG</span>
        <h1>کالاها و خدمات {business.name}</h1>
        <p>تعریف کالا و خدمت، کدگذاری و مدیریت قیمت‌های پایه فروش و خرید</p>
        <div className="dashboard-shortcuts"><Link className="back-link" href={`/dashboard/${businessId}`}>بازگشت به نمای کلی</Link></div>
      </section>
      {missingSchema ? <p className="form-message error" role="alert">ماژول کالا و انبار هنوز در این محیط پایگاه داده نصب نشده است؛ migration آن در مخزن آماده بررسی است و روی دیتابیس اصلی اعمال نشده.</p> : null}
      <ProductsPanel businessId={businessId} products={products ?? []}
        canRead={permissions.has("inventory.items.read") && !missingSchema}
        canCreate={permissions.has("inventory.items.manage") && !missingSchema} />
    </main>
  );
}
