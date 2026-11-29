"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const schema = z.object({
  businessId: z.string().uuid(),
  name: z.string().trim().min(2).max(180),
  sku: z.string().trim().max(80).optional(),
  barcode: z.string().trim().max(80).optional(),
  productType: z.enum(["goods", "service"]),
  unitName: z.string().trim().min(1).max(24),
  salePrice: z.number().finite().min(0).max(9999999999999999),
  purchasePrice: z.number().finite().min(0).max(9999999999999999),
  description: z.string().trim().max(2000).optional(),
});

export type ProductActionResult = { error?: string; notice?: string };

export async function createProductAction(input: unknown): Promise<ProductActionResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: "اطلاعات محصول معتبر نیست؛ فیلدها و قیمت‌ها را بررسی کنید." };

  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: "برای ادامه وارد حساب شوید." };

  const { error } = await supabase.from("products").insert({
    business_id: parsed.data.businessId,
    created_by: auth.user.id,
    name: parsed.data.name,
    sku: parsed.data.sku || null,
    barcode: parsed.data.barcode || null,
    product_type: parsed.data.productType,
    unit_name: parsed.data.unitName,
    sale_price: parsed.data.salePrice,
    purchase_price: parsed.data.purchasePrice,
    description: parsed.data.description || null,
  });
  if (error) {
    if (error.code === "23505") return { error: "کد کالا یا بارکد تکراری است." };
    return { error: "ثبت کالا انجام نشد؛ مجوز و اطلاعات را بررسی کنید." };
  }

  revalidatePath(`/dashboard/${parsed.data.businessId}/products`);
  revalidatePath(`/dashboard/${parsed.data.businessId}`);
  return { notice: "کالا یا خدمت با موفقیت ثبت شد." };
}
