"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const movementSchema = z.object({
  businessId: z.string().uuid(),
  productId: z.string().uuid(),
  movementType: z.enum(["in", "out", "transfer"]),
  quantity: z.number().finite().positive().max(999999999999),
  fromBranchId: z.string().uuid().optional(),
  fromWarehouseId: z.string().uuid().optional(),
  toBranchId: z.string().uuid().optional(),
  toWarehouseId: z.string().uuid().optional(),
  note: z.string().trim().max(1000).optional(),
}).superRefine((v, ctx) => {
  if (v.movementType === "in" && (!v.toBranchId || !v.toWarehouseId)) ctx.addIssue({code:"custom",message:"انبار مقصد را انتخاب کنید."});
  if (v.movementType === "out" && (!v.fromBranchId || !v.fromWarehouseId)) ctx.addIssue({code:"custom",message:"انبار مبدأ را انتخاب کنید."});
  if (v.movementType === "transfer" && (!v.fromBranchId || !v.fromWarehouseId || !v.toBranchId || !v.toWarehouseId || v.fromWarehouseId === v.toWarehouseId)) ctx.addIssue({code:"custom",message:"مبدأ و مقصد معتبر و متفاوت انتخاب کنید."});
});

export type StockMovementResult = { error?: string; notice?: string };

export async function createStockMovementAction(input: unknown): Promise<StockMovementResult> {
  const parsed = movementSchema.safeParse(input);
  if (!parsed.success) return { error: "اطلاعات گردش موجودی معتبر نیست." };
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: "برای ادامه وارد حساب شوید." };

  const v = parsed.data;
  const { error } = await supabase.from("stock_movements").insert({
    business_id: v.businessId,
    product_id: v.productId,
    movement_type: v.movementType,
    quantity: v.quantity,
    from_branch_id: v.fromBranchId ?? null,
    from_warehouse_id: v.fromWarehouseId ?? null,
    to_branch_id: v.toBranchId ?? null,
    to_warehouse_id: v.toWarehouseId ?? null,
    note: v.note || null,
    created_by: auth.user.id,
  });
  if (error) {
    if (error.code === "23514" || error.code === "P0001" || error.code === "22023") {
      return { error: "موجودی کافی نیست یا انبار، کالا و نوع گردش با هم سازگار نیستند." };
    }
    if (error.code === "42501") return { error: "برای این عملیات در شعبه مبدأ و مقصد مجوز کافی ندارید." };
    return { error: "ثبت گردش موجودی انجام نشد؛ وضعیت انبارها و دسترسی‌ها را بررسی کنید." };
  }

  revalidatePath(`/dashboard/${v.businessId}/inventory`);
  revalidatePath(`/dashboard/${v.businessId}`);
  return { notice: "گردش موجودی ثبت شد و مانده انبار به‌روزرسانی شد." };
}
