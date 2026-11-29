"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type PurchasingActionResult = { error?: string; notice?: string };
const uuid = z.string().uuid();
const supplierSchema = z.object({
  businessId: uuid,
  name: z.string().trim().min(2).max(180),
  legalName: z.string().trim().max(180).optional(),
  nationalId: z.string().trim().max(40).optional(),
  phone: z.string().trim().max(32).optional(),
  email: z.string().trim().max(254).optional(),
  address: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(2000).optional(),
});
const orderSchema = z.object({
  businessId: uuid,
  branchId: uuid,
  warehouseId: uuid,
  supplierId: uuid,
  orderNumber: z.string().trim().min(1).max(48),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expectedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  notes: z.string().trim().max(2000).optional(),
  items: z.array(z.object({
    productId: uuid,
    quantity: z.number().finite().positive().max(999999999),
    unitCost: z.number().finite().nonnegative().max(999999999999),
  })).min(1).max(100),
});
const receiveSchema = z.object({
  businessId: uuid,
  orderId: uuid,
  idempotencyKey: uuid,
  note: z.string().trim().max(1000).optional(),
  items: z.array(z.object({ orderItemId: uuid, quantity: z.number().finite().positive().max(999999999) })).min(1).max(100),
});

async function clientForUser() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  return error || !data.user ? null : { supabase, user: data.user };
}
function refresh(businessId: string) {
  revalidatePath(`/dashboard/${businessId}/purchasing`);
  revalidatePath(`/dashboard/${businessId}/inventory`);
  revalidatePath(`/dashboard/${businessId}`);
}

export async function createSupplierAction(input: unknown): Promise<PurchasingActionResult> {
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) return { error: "اطلاعات تأمین‌کننده معتبر نیست." };
  const ctx = await clientForUser();
  if (!ctx) return { error: "برای ادامه وارد حساب شوید." };
  const v = parsed.data;
  const { error } = await ctx.supabase.from("suppliers").insert({
    business_id: v.businessId, name: v.name, legal_name: v.legalName || null,
    national_id: v.nationalId || null, phone: v.phone || null,
    email: v.email || null, address: v.address || null,
    notes: v.notes || null, created_by: ctx.user.id,
  });
  if (error?.code === "23505") return { error: "شناسه ملی این تأمین‌کننده قبلاً ثبت شده است." };
  if (error) return { error: error.code === "42501" ? "مجوز مدیریت تأمین‌کنندگان را ندارید." : "ثبت تأمین‌کننده انجام نشد." };
  refresh(v.businessId);
  return { notice: "تأمین‌کننده با موفقیت ثبت شد." };
}

export async function createPurchaseOrderAction(input: unknown): Promise<PurchasingActionResult> {
  const parsed = orderSchema.safeParse(input);
  if (!parsed.success) return { error: "اطلاعات سفارش خرید یا اقلام آن معتبر نیست." };
  const ctx = await clientForUser();
  if (!ctx) return { error: "برای ادامه وارد حساب شوید." };
  const v = parsed.data;
  const { error } = await ctx.supabase.rpc("create_purchase_order_draft", {
    p_business_id: v.businessId,
    p_branch_id: v.branchId,
    p_warehouse_id: v.warehouseId,
    p_supplier_id: v.supplierId,
    p_order_number: v.orderNumber,
    p_items: v.items.map(item => ({
      product_id: item.productId, quantity: item.quantity, unit_cost: item.unitCost,
    })),
    p_order_date: v.orderDate,
    p_expected_at: v.expectedAt || null,
    p_notes: v.notes || null,
  });
  if (error) {
    if (error.code === "23505") return { error: "شماره سفارش در این کسب‌وکار تکراری است." };
    if (error.code === "42501") return { error: "برای ثبت سفارش در این شعبه مجوز کافی ندارید." };
    return { error: "ثبت سفارش خرید انجام نشد؛ تأمین‌کننده، انبار و اقلام را بررسی کنید." };
  }
  refresh(v.businessId);
  return { notice: "پیش‌نویس سفارش خرید ایجاد شد." };
}

export async function submitPurchaseOrderAction(input: { businessId: string; orderId: string }): Promise<PurchasingActionResult> {
  const parsed = z.object({ businessId: uuid, orderId: uuid }).safeParse(input);
  if (!parsed.success) return { error: "درخواست ارسال سفارش معتبر نیست." };
  const ctx = await clientForUser();
  if (!ctx) return { error: "برای ادامه وارد حساب شوید." };
  const { error } = await ctx.supabase.rpc("submit_purchase_order", { p_purchase_order_id: parsed.data.orderId });
  if (error) return { error: error.code === "42501" ? "مجوز ارسال سفارش را ندارید." : "ارسال سفارش انجام نشد؛ حداقل یک قلم کالای معتبر لازم است." };
  refresh(parsed.data.businessId);
  return { notice: "سفارش برای تأمین‌کننده ثبت شد و آماده دریافت است." };
}

export async function receivePurchaseOrderAction(input: unknown): Promise<PurchasingActionResult> {
  const parsed = receiveSchema.safeParse(input);
  if (!parsed.success) return { error: "مقادیر دریافت کالا معتبر نیست." };
  const ctx = await clientForUser();
  if (!ctx) return { error: "برای ادامه وارد حساب شوید." };
  const v = parsed.data;
  const { error } = await ctx.supabase.rpc("receive_purchase_order", {
    p_purchase_order_id: v.orderId,
    p_idempotency_key: v.idempotencyKey || randomUUID(),
    p_items: v.items.map(item => ({
      purchase_order_item_id: item.orderItemId, quantity: item.quantity,
    })),
    p_note: v.note || null,
  });
  if (error) {
    if (error.code === "42501") return { error: "برای دریافت کالا در این شعبه مجوز کافی ندارید." };
    if (error.code === "23514" || error.code === "22023") return { error: "مقدار دریافت از مانده سفارش بیشتر است یا سفارش آماده دریافت نیست." };
    return { error: "ثبت دریافت کالا انجام نشد." };
  }
  refresh(v.businessId);
  return { notice: "دریافت ثبت شد و موجودی انبار به‌صورت خودکار به‌روزرسانی شد." };
}
