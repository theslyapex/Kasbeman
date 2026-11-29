"use server";

import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const schema = z.object({
  businessId: z.string().uuid(),
  query: z.string().trim().min(2).max(80),
});

export type GlobalSearchItem = {
  id: string;
  type: "customer" | "ticket" | "product" | "sale";
  title: string;
  detail: string;
  href: string;
};

export type GlobalSearchResult = {
  items: GlobalSearchItem[];
  error?: string;
};

export async function searchBusinessAction(input: unknown): Promise<GlobalSearchResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { items: [], error: "عبارت جست‌وجو باید بین ۲ تا ۸۰ نویسه باشد." };

  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { items: [], error: "برای جست‌وجو ابتدا وارد حساب شوید." };

  const { businessId } = parsed.data;
  const term = parsed.data.query.replace(/[^A-Za-z0-9\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\s@.+-]/g, " ").replace(/\s+/g, " ").trim();
  if (term.length < 2) return { items: [], error: "عبارت جست‌وجو معتبر نیست." };
  const pattern = `%${term}%`;

  const [customers, tickets, products, sales] = await Promise.all([
    supabase.from("customers").select("id,name,company_name,phone")
      .eq("business_id", businessId)
      .or(`name.ilike.${pattern},company_name.ilike.${pattern},phone.ilike.${pattern}`)
      .limit(8),
    supabase.from("tickets").select("id,ticket_number,title,status")
      .eq("business_id", businessId).is("archived_at", null)
      .or(`ticket_number.ilike.${pattern},title.ilike.${pattern}`)
      .order("updated_at", { ascending: false }).limit(8),
    supabase.from("products").select("id,name,sku,barcode")
      .eq("business_id", businessId).eq("status", "active")
      .or(`name.ilike.${pattern},sku.ilike.${pattern},barcode.ilike.${pattern}`)
      .limit(8),
    supabase.from("sales").select("id,sale_number,customer_name,status,grand_total")
      .eq("business_id", businessId)
      .or(`sale_number.ilike.${pattern},customer_name.ilike.${pattern}`)
      .order("created_at", { ascending: false }).limit(8),
  ]);

  const failures = [customers, tickets, products, sales].filter(
    result => result.error && result.error.code !== "42P01" && result.error.code !== "PGRST205",
  );
  if (failures.length) return { items: [], error: "جست‌وجو کامل نشد؛ دسترسی‌ها یا اتصال را بررسی کنید." };

  const items: GlobalSearchItem[] = [
    ...(customers.data ?? []).map(row => ({
      id: row.id, type: "customer" as const, title: row.name,
      detail: [row.company_name, row.phone].filter(Boolean).join(" · ") || "پرونده مشتری",
      href: `/dashboard/${businessId}/customers`,
    })),
    ...(tickets.data ?? []).map(row => ({
      id: row.id, type: "ticket" as const, title: row.title,
      detail: `${row.ticket_number} · ${row.status}`,
      href: `/dashboard/${businessId}/tickets`,
    })),
    ...(products.data ?? []).map(row => ({
      id: row.id, type: "product" as const, title: row.name,
      detail: row.sku || row.barcode || "کالا یا خدمت",
      href: `/dashboard/${businessId}/products`,
    })),
    ...(sales.data ?? []).map(row => ({
      id: row.id, type: "sale" as const, title: row.sale_number,
      detail: [row.customer_name, `${Number(row.grand_total).toLocaleString("fa-IR")} ریال`].filter(Boolean).join(" · "),
      href: `/dashboard/${businessId}/sales`,
    })),
  ];

  return { items };
}
