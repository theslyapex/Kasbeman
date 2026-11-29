"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();
const dateOrEmpty = z.string().optional().transform((value) => value?.trim() || null);
const checksum = z.string().regex(/^[a-fA-F0-9]{64}$/);

async function getAuthorizedAdmin() {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect("/login");
  if (data.user.app_metadata?.platform_tax_admin !== true) redirect("/dashboard");
  return supabase;
}

function fail(message: string): never {
  redirect("/platform-admin/tax-legal?error=" + encodeURIComponent(message));
}

function success(message: string): never {
  revalidatePath("/platform-admin/tax-legal");
  revalidatePath("/dashboard");
  redirect("/platform-admin/tax-legal?notice=" + encodeURIComponent(message));
}

export async function createTaxLegalSourceAction(formData: FormData): Promise<void> {
  const parsed = z.object({
    title: z.string().trim().min(3).max(200),
    authority: z.string().trim().min(2).max(200),
    sourceType: z.enum(["official_gazette", "government_portal", "tax_authority", "official_document"]),
    canonicalUrl: z.string().url().startsWith("https://").max(1000),
  }).safeParse({
    title: formData.get("title"),
    authority: formData.get("authority"),
    sourceType: formData.get("sourceType"),
    canonicalUrl: formData.get("canonicalUrl"),
  });
  if (!parsed.success) fail("اطلاعات منبع معتبر نیست.");
  const supabase = await getAuthorizedAdmin();
  const { error } = await supabase.rpc("tax_admin_create_source", {
    p_title: parsed.data.title,
    p_authority: parsed.data.authority,
    p_source_type: parsed.data.sourceType,
    p_canonical_url: parsed.data.canonicalUrl,
    p_is_primary_source: true,
    p_trust_level: "official",
  });
  if (error) fail(error.code === "23505" ? "این نشانی منبع قبلاً ثبت شده است." : "ثبت منبع انجام نشد؛ نشانی و اطلاعات را بررسی کنید.");
  success("منبع رسمی ثبت شد.");
}

export async function createTaxLegalDocumentAction(formData: FormData): Promise<void> {
  const parsed = z.object({
    documentType: z.enum(["direct_tax_law", "vat_law", "taxpayer_system_law", "annual_budget", "bylaw", "circular", "directive", "resolution", "ruling", "other"]),
    title: z.string().trim().min(3).max(300),
    issuingAuthority: z.string().trim().min(2).max(200),
    documentNumber: z.string().trim().max(120).optional(),
    canonicalIdentifier: z.string().trim().min(3).max(160),
    adoptedAt: dateOrEmpty,
    publishedAt: dateOrEmpty,
    sourceId: uuid,
  }).safeParse({
    documentType: formData.get("documentType"),
    title: formData.get("title"),
    issuingAuthority: formData.get("issuingAuthority"),
    documentNumber: formData.get("documentNumber"),
    canonicalIdentifier: formData.get("canonicalIdentifier"),
    adoptedAt: formData.get("adoptedAt"),
    publishedAt: formData.get("publishedAt"),
    sourceId: formData.get("sourceId"),
  });
  if (!parsed.success) fail("اطلاعات سند قانونی معتبر نیست.");
  const supabase = await getAuthorizedAdmin();
  const { error } = await supabase.rpc("tax_admin_create_document", {
    p_document_type: parsed.data.documentType,
    p_title: parsed.data.title,
    p_issuing_authority: parsed.data.issuingAuthority,
    p_document_number: parsed.data.documentNumber || null,
    p_canonical_identifier: parsed.data.canonicalIdentifier,
    p_adopted_at: parsed.data.adoptedAt,
    p_published_at: parsed.data.publishedAt,
    p_source_id: parsed.data.sourceId,
  });
  if (error) fail("ثبت سند انجام نشد؛ منبع باید از نوع رسمی و فعال باشد.");
  success("سند قانونی به‌صورت پیش‌نویس ثبت شد.");
}

export async function createTaxLegalVersionAction(formData: FormData): Promise<void> {
  const parsed = z.object({
    documentId: uuid,
    versionNumber: z.coerce.number().int().positive().max(9999),
    validFrom: z.string().date(),
    validUntil: dateOrEmpty,
    sourceId: uuid,
    sourceUrl: z.string().url().startsWith("https://").max(1000),
    sourceChecksum: checksum,
    supersedesVersionId: z.string().nullable().optional(),
  }).safeParse({
    documentId: formData.get("documentId"),
    versionNumber: formData.get("versionNumber"),
    validFrom: formData.get("validFrom"),
    validUntil: formData.get("validUntil"),
    sourceId: formData.get("sourceId"),
    sourceUrl: formData.get("sourceUrl"),
    sourceChecksum: formData.get("sourceChecksum"),
    supersedesVersionId: formData.get("supersedesVersionId"),
  });
  if (!parsed.success) fail("اطلاعات نسخه معتبر نیست؛ SHA-256 باید دقیقاً ۶۴ رقم هگزادسیمال باشد.");
  const supabase = await getAuthorizedAdmin();
  const { error } = await supabase.rpc("tax_admin_create_version", {
    p_document_id: parsed.data.documentId,
    p_version_number: parsed.data.versionNumber,
    p_valid_from: parsed.data.validFrom,
    p_valid_until: parsed.data.validUntil,
    p_source_id: parsed.data.sourceId,
    p_source_url: parsed.data.sourceUrl,
    p_source_checksum: parsed.data.sourceChecksum.toLowerCase(),
    p_supersedes_version_id: parsed.data.supersedesVersionId || null,
  });
  if (error) fail("ایجاد نسخه انجام نشد؛ بازه اعتبار، منبع رسمی و عدم هم‌پوشانی نسخه‌ها را بررسی کنید.");
  success("نسخه پیش‌نویس ساخته شد؛ اکنون مواد قانونی آن را وارد کنید.");
}

export async function addTaxLegalProvisionAction(formData: FormData): Promise<void> {
  const parsed = z.object({
    versionId: uuid,
    parentProvisionId: z.string().optional(),
    provisionKind: z.enum(["chapter", "section", "article", "paragraph", "note", "clause", "annex"]),
    provisionNumber: z.string().trim().min(1).max(80),
    heading: z.string().trim().max(500).optional(),
    officialText: z.string().trim().min(1).max(100000),
    normalizedText: z.string().trim().max(100000).optional(),
    displayOrder: z.coerce.number().int().min(0).max(1000000),
  }).safeParse({
    versionId: formData.get("versionId"),
    parentProvisionId: formData.get("parentProvisionId"),
    provisionKind: formData.get("provisionKind"),
    provisionNumber: formData.get("provisionNumber"),
    heading: formData.get("heading"),
    officialText: formData.get("officialText"),
    normalizedText: formData.get("normalizedText"),
    displayOrder: formData.get("displayOrder") || "0",
  });
  if (!parsed.success) fail("اطلاعات ماده یا بند قانونی معتبر نیست.");
  const supabase = await getAuthorizedAdmin();
  const { error } = await supabase.rpc("tax_admin_add_provision", {
    p_version_id: parsed.data.versionId,
    p_parent_provision_id: parsed.data.parentProvisionId || null,
    p_provision_kind: parsed.data.provisionKind,
    p_provision_number: parsed.data.provisionNumber,
    p_heading: parsed.data.heading || null,
    p_official_text: parsed.data.officialText,
    p_normalized_text: parsed.data.normalizedText || null,
    p_display_order: parsed.data.displayOrder,
  });
  if (error) fail("ثبت ماده انجام نشد؛ نسخه باید هنوز پیش‌نویس باشد و والد به همان نسخه تعلق داشته باشد.");
  success("ماده قانونی به نسخه پیش‌نویس افزوده شد.");
}

export async function submitTaxLegalDocumentAction(formData: FormData): Promise<void> {
  const parsed = z.object({ documentId: uuid }).safeParse({ documentId: formData.get("documentId") });
  if (!parsed.success) fail("شناسه سند معتبر نیست.");
  const supabase = await getAuthorizedAdmin();
  const { error } = await supabase.rpc("tax_admin_submit_document", { p_document_id: parsed.data.documentId });
  if (error) fail("ارسال برای بازبینی انجام نشد؛ سند باید حداقل یک نسخه پیش‌نویس داشته باشد.");
  success("سند برای بازبینی مستقل ارسال شد.");
}

export async function reviewTaxLegalVersionAction(formData: FormData): Promise<void> {
  const parsed = z.object({
    versionId: uuid,
    decision: z.enum(["approved", "rejected", "returned"]),
    notes: z.string().trim().max(3000).optional(),
  }).safeParse({
    versionId: formData.get("versionId"),
    decision: formData.get("decision"),
    notes: formData.get("notes"),
  });
  if (!parsed.success) fail("اطلاعات بازبینی معتبر نیست.");
  const supabase = await getAuthorizedAdmin();
  const { error } = await supabase.rpc("tax_admin_review_version", {
    p_version_id: parsed.data.versionId,
    p_decision: parsed.data.decision,
    p_notes: parsed.data.notes || null,
  });
  if (error) fail(error.code === "42501" ? "بازبینی باید توسط مدیر متفاوت از ثبت‌کننده انجام شود." : "ثبت نتیجه بازبینی انجام نشد.");
  success(parsed.data.decision === "approved" ? "نسخه تأیید شد؛ برای انتشار آماده است." : "نتیجه بازبینی ثبت شد.");
}

export async function publishTaxLegalVersionAction(formData: FormData): Promise<void> {
  const parsed = z.object({ versionId: uuid }).safeParse({ versionId: formData.get("versionId") });
  if (!parsed.success) fail("شناسه نسخه معتبر نیست.");
  const supabase = await getAuthorizedAdmin();
  const { error } = await supabase.rpc("tax_admin_publish_version", { p_version_id: parsed.data.versionId });
  if (error) fail("انتشار انجام نشد؛ نسخه باید تأیید شده و دارای متن مواد قانونی باشد.");
  success("نسخه قانونی منتشر شد.");
}
