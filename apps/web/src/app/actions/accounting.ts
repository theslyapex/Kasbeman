"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const decimalAmountSchema = z.string().regex(/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/);

function decimalToMinorUnits(value: string): bigint {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt((fraction + "00").slice(0, 2));
}

const lineSchema = z.object({
  accountId: z.string().uuid(),
  description: z.string().trim().max(500).optional(),
  debit: decimalAmountSchema,
  credit: decimalAmountSchema,
}).superRefine((line, context) => {
  const debit = decimalToMinorUnits(line.debit);
  const credit = decimalToMinorUnits(line.credit);
  if ((debit > BigInt(0) && credit > BigInt(0)) || (debit === BigInt(0) && credit === BigInt(0))) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "هر ردیف باید دقیقاً یک مبلغ بدهکار یا بستانکار داشته باشد.",
    });
  }
});

const draftSchema = z.object({
  businessId: z.string().uuid(),
  entryNumber: z.string().trim().min(1).max(40),
  entryDate: z.string().date(),
  description: z.string().trim().min(2).max(1000),
  lines: z.array(lineSchema).min(2).max(100),
});

export type AccountingActionResult = { error?: string; notice?: string; entryId?: string };

function accountingError(code?: string) {
  if (code === "42501") return "برای این کسب‌وکار مجوز انجام عملیات حسابداری را ندارید.";
  if (code === "23505") return "شماره سند تکراری است؛ شماره دیگری وارد کنید.";
  if (code === "23514" || code === "22023") return "اطلاعات سند یا تراز بدهکار و بستانکار معتبر نیست.";
  if (code === "55000") return "سند قطعی‌شده قابل ویرایش یا ثبت مجدد نیست.";
  return "عملیات حسابداری انجام نشد؛ اطلاعات و دسترسی‌ها را بررسی کنید.";
}

export async function createAccountingJournalDraftAction(input: unknown): Promise<AccountingActionResult> {
  const parsed = draftSchema.safeParse(input);
  if (!parsed.success) return { error: "اطلاعات سند حسابداری معتبر نیست؛ هر ردیف باید فقط بدهکار یا بستانکار باشد." };

  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: "برای ادامه وارد حساب شوید." };

  const value = parsed.data;
  const { data, error } = await supabase.rpc("create_accounting_journal_draft", {
    p_business_id: value.businessId,
    p_entry_number: value.entryNumber,
    p_entry_date: value.entryDate,
    p_description: value.description,
    p_lines: value.lines.map((line) => ({
      account_id: line.accountId,
      description: line.description || null,
      debit: line.debit,
      credit: line.credit,
    })),
  });

  if (error) return { error: accountingError(error.code) };
  revalidatePath("/dashboard/" + value.businessId + "/accounting");
  revalidatePath("/dashboard/" + value.businessId);
  return { notice: "پیش‌نویس سند حسابداری با موفقیت ایجاد شد.", entryId: data as string };
}

export async function postAccountingJournalEntryAction(input: unknown): Promise<AccountingActionResult> {
  const parsed = z.object({ businessId: z.string().uuid(), entryId: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { error: "شناسه سند حسابداری معتبر نیست." };

  const supabase = await createSupabaseServerClient();
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError || !auth.user) return { error: "برای ادامه وارد حساب شوید." };

  const { error } = await supabase.rpc("post_accounting_journal_entry", {
    p_journal_entry_id: parsed.data.entryId,
  });
  if (error) return { error: accountingError(error.code) };

  revalidatePath("/dashboard/" + parsed.data.businessId + "/accounting");
  revalidatePath("/dashboard/" + parsed.data.businessId);
  return { notice: "سند حسابداری با موفقیت قطعی شد و دیگر قابل ویرایش نیست." };
}
