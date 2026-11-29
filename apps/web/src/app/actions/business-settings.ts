"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const schema = z.object({
  businessId: z.string().uuid(),
  name: z.string().trim().min(2).max(160),
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/),
});

export type BusinessSettingsResult = { error?: string; notice?: string };

export async function updateBusinessSettingsAction(input: unknown): Promise<BusinessSettingsResult> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return { error: "نام کسب‌وکار یا شناسه لاتین معتبر نیست." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: "برای ادامه وارد حساب شوید." };

  const { businessId, name, slug } = parsed.data;
  const { data, error } = await supabase
    .from("businesses")
    .update({ name, slug, updated_at: new Date().toISOString() })
    .eq("id", businessId)
    .select("id")
    .maybeSingle();

  if (error?.code === "23505") return { error: "این شناسه لاتین قبلاً برای کسب‌وکار دیگری ثبت شده است." };
  if (error) return { error: "ذخیره تنظیمات انجام نشد؛ اطلاعات و دسترسی‌ها را بررسی کنید." };
  if (!data) return { error: "مجوز مدیریت تنظیمات این کسب‌وکار را ندارید." };

  revalidatePath(`/dashboard/${businessId}`);
  revalidatePath(`/dashboard/${businessId}/settings`);
  return { notice: "تنظیمات کسب‌وکار به‌روزرسانی شد." };
}
