"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const itemSchema = z.object({
  product_id: z.string().uuid(),
  quantity: z.number().finite().positive().max(999999999),
  discount_amount: z.number().finite().min(0).max(999999999999),
  tax_amount: z.number().finite().min(0).max(999999999999),
});
const draftSchema = z.object({
  businessId: z.string().uuid(), branchId: z.string().uuid(), warehouseId: z.string().uuid(),
  saleNumber: z.string().trim().min(1).max(40),
  customerId: z.string().uuid().nullable().optional(),
  customerName: z.string().trim().max(180).optional(),
  notes: z.string().trim().max(2000).optional(),
  items: z.array(itemSchema).min(1).max(100),
});
export type SalesActionResult = { error?: string; notice?: string };

function errorMessage(code?: string) {
  if (code === "42501") return "برای این شعبه مجوز ثبت یا تأیید فاکتور را ندارید.";
  if (code === "23505") return "شماره فاکتور تکراری است؛ شماره دیگری وارد کنید.";
  if (code === "22023" || code === "23514") return "اطلاعات فاکتور یا اقلام آن معتبر نیست.";
  if (code === "P0001") return "موجودی کافی نیست یا وضعیت کالا و انبار اجازه تأیید نمی‌دهد.";
  return "عملیات فاکتور انجام نشد؛ اطلاعات و دسترسی‌ها را بررسی کنید.";
}

export async function createSaleDraftAction(input: unknown): Promise<SalesActionResult> {
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return { error: "اطلاعات فاکتور معتبر نیست." };
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: "برای ادامه وارد حساب شوید." };
  const v = parsed.data;
  const { error } = await supabase.rpc("create_sale_draft", {
    p_business_id: v.businessId, p_branch_id: v.branchId, p_warehouse_id: v.warehouseId,
    p_sale_number: v.saleNumber, p_items: v.items, p_customer_id: v.customerId || null,
    p_customer_name: v.customerName || null, p_notes: v.notes || null,
  });
  if (error) return { error: errorMessage(error.code) };
  revalidatePath(`/dashboard/${v.businessId}/sales`);
  revalidatePath(`/dashboard/${v.businessId}`);
  return { notice: "پیش‌نویس فاکتور با موفقیت ایجاد شد." };
}

export async function confirmSaleAction(input: { businessId: string; saleId: string }): Promise<SalesActionResult> {
  const parsed = z.object({ businessId: z.string().uuid(), saleId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { error: "شناسه فاکتور معتبر نیست." };
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: "برای ادامه وارد حساب شوید." };
  const { error } = await supabase.rpc("confirm_sale", { p_sale_id: parsed.data.saleId });
  if (error) return { error: errorMessage(error.code) };
  revalidatePath(`/dashboard/${parsed.data.businessId}/sales`);
  revalidatePath(`/dashboard/${parsed.data.businessId}/inventory`);
  revalidatePath(`/dashboard/${parsed.data.businessId}`);
  return { notice: "فاکتور تأیید شد و موجودی کالاهای انبار به‌روزرسانی شد." };
}


const receiptSchema = z.object({
  businessId: z.string().uuid(), saleId: z.string().uuid(),
  amount: z.number().finite().positive().max(999999999999),
  paymentMethod: z.enum(["cash", "card", "bank_transfer", "cheque", "other"]),
  idempotencyKey: z.string().uuid(),
  reference: z.string().trim().max(120).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export async function recordCustomerReceiptAction(input: unknown): Promise<SalesActionResult> {
  const parsed = receiptSchema.safeParse(input);
  if (!parsed.success) return { error: "اطلاعات دریافت وجه معتبر نیست." };
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: "برای ادامه وارد حساب شوید." };
  const v = parsed.data;
  const { error } = await supabase.rpc("record_customer_receipt", {
    p_sale_id: v.saleId, p_amount: v.amount, p_payment_method: v.paymentMethod,
    p_idempotency_key: v.idempotencyKey, p_reference: v.reference || null, p_notes: v.notes || null,
  });
  if (error) {
    if (error.code === "42501") return { error: "مجوز ثبت دریافت وجه برای این شعبه را ندارید." };
    if (error.code === "23514") return { error: "مبلغ از مانده قابل دریافت فاکتور بیشتر است." };
    if (error.code === "22023") return { error: "اطلاعات دریافت یا کلید درخواست تکراری معتبر نیست." };
    if (error.code === "P0002") return { error: "فاکتور مشتری پیدا نشد یا هنوز تأیید نشده است." };
    return { error: errorMessage(error.code) };
  }
  revalidatePath(`/dashboard/${v.businessId}/sales`);
  revalidatePath(`/dashboard/${v.businessId}`);
  return { notice: "دریافت وجه با موفقیت ثبت شد." };
}

export async function reverseCustomerReceiptAction(input: { businessId: string; receiptId: string; reason: string }): Promise<SalesActionResult> {
  const parsed = z.object({ businessId: z.string().uuid(), receiptId: z.string().uuid(), reason: z.string().trim().min(3).max(500) }).safeParse(input);
  if (!parsed.success) return { error: "علت برگشت باید حداقل ۳ و حداکثر ۵۰۰ نویسه باشد." };
  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: "برای ادامه وارد حساب شوید." };
  const { error } = await supabase.rpc("reverse_customer_receipt", {
    p_receipt_id: parsed.data.receiptId, p_reason: parsed.data.reason,
  });
  if (error) {
    if (error.code === "42501") return { error: "مجوز برگشت دریافت وجه را ندارید." };
    if (error.code === "23505") return { error: "این دریافت قبلاً برگشت خورده است." };
    if (error.code === "22023") return { error: "علت برگشت معتبر نیست." };
    return { error: errorMessage(error.code) };
  }
  revalidatePath(`/dashboard/${parsed.data.businessId}/sales`);
  revalidatePath(`/dashboard/${parsed.data.businessId}`);
  return { notice: "برگشت دریافت ثبت شد؛ سوابق قبلی حذف نشده‌اند." };
}
