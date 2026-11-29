"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { updateBusinessSettingsAction } from "@/app/actions/business-settings";

export function BusinessSettingsPanel(props: {
  businessId: string;
  name: string;
  slug: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [result, setResult] = useState<{ error?: string; notice?: string }>({});

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      const response = await updateBusinessSettingsAction({
        businessId: props.businessId,
        name: String(data.get("name") ?? ""),
        slug: String(data.get("slug") ?? ""),
      });
      setResult(response);
      if (response.notice) router.refresh();
    });
  }

  return (
    <div className="customer-workspace">
      {result.error ? <p className="form-message error" role="alert">{result.error}</p> : null}
      {result.notice ? <p className="form-message notice" role="status">{result.notice}</p> : null}
      <section className="team-card customer-form-card">
        <h2>اطلاعات عمومی کسب‌وکار</h2>
        <p>نام نمایشی و شناسه لاتین فضای کاری را مدیریت کن. شناسه لاتین باید یکتا باشد.</p>
        <form className="customer-form" onSubmit={submit}>
          <div className="customer-fields">
            <label className="field">
              <span>نام کسب‌وکار</span>
              <input name="name" defaultValue={props.name} minLength={2} maxLength={160} required disabled={!props.canManage || busy} />
            </label>
            <label className="field">
              <span>شناسه لاتین</span>
              <input name="slug" defaultValue={props.slug} minLength={3} maxLength={63} pattern="[a-z0-9][a-z0-9-]{1,61}[a-z0-9]" dir="ltr" required disabled={!props.canManage || busy} />
            </label>
          </div>
          {props.canManage ? (
            <button className="form-submit" type="submit" disabled={busy}>
              {busy ? "در حال ذخیره..." : "ذخیره تنظیمات"}
            </button>
          ) : (
            <p className="form-message">برای تغییر این اطلاعات، مجوز business.settings.manage لازم است.</p>
          )}
        </form>
      </section>
    </div>
  );
}
