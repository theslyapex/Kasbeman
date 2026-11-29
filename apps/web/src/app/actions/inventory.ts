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


const warehouseSchema = z.object({
  businessId: z.string().uuid(),
  branchId: z.string().uuid(),
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().regex(/^[A-Za-z0-9_-]{2,24}$/),
});
export async function createWarehouseAction(input: unknown): Promise<StockMovementResult> {
  const parsed = warehouseSchema.safeParse(input);
  if (!parsed.success) return { error: "نام یا کد انبار معتبر نیست." };
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: "برای ادامه وارد حساب شوید." };
  const v = parsed.data;
  const { error } = await supabase.from("warehouses").insert({
    business_id: v.businessId, branch_id: v.branchId, name: v.name,
    code: v.code, created_by: auth.user.id,
  });
  if (error) {
    if (error.code === "23505") return { error: "کد انبار در این کسب‌وکار تکراری است." };
    if (error.code === "42501") return { error: "برای ساخت انبار در این شعبه مجوز ندارید." };
    return { error: "ساخت انبار انجام نشد؛ شعبه و اطلاعات را بررسی کنید." };
  }
  revalidatePath(`/dashboard/${v.businessId}/inventory`);
  revalidatePath(`/dashboard/${v.businessId}`);
  return { notice: "انبار جدید ایجاد شد." };
}

export async function setWarehouseActiveAction(input: { businessId: string; warehouseId: string; active: boolean }): Promise<StockMovementResult> {
  const parsed = z.object({ businessId: z.string().uuid(), warehouseId: z.string().uuid(), active: z.boolean() }).safeParse(input);
  if (!parsed.success) return { error: "درخواست معتبر نیست." };
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: "برای ادامه وارد حساب شوید." };
  const { error } = await supabase.from("warehouses").update({ status: parsed.data.active ? "active" : "inactive" })
    .eq("business_id", parsed.data.businessId).eq("id", parsed.data.warehouseId);
  if (error) {
    if (error.code === "42501") return { error: "برای تغییر وضعیت این انبار مجوز ندارید." };
    return { error: "تغییر وضعیت انبار انجام نشد." };
  }
  revalidatePath(`/dashboard/${parsed.data.businessId}/inventory`);
  return { notice: parsed.data.active ? "انبار فعال شد." : "انبار غیرفعال شد." };
}
