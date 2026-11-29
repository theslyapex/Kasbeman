"use client";

import { useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { searchBusinessAction, type GlobalSearchItem } from "@/app/actions/global-search";

const labels: Record<GlobalSearchItem["type"], string> = {
  customer: "مشتری",
  ticket: "تیکت",
  product: "کالا / خدمت",
  sale: "فاکتور",
};

export function GlobalSearchPanel({ businessId }: { businessId: string }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<GlobalSearchItem[]>([]);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    startTransition(async () => {
      const result = await searchBusinessAction({ businessId, query });
      setItems(result.items);
      setError(result.error ?? "");
      setSearched(true);
    });
  }

  return (
    <div className="customer-workspace">
      <section className="team-card customer-form-card global-search-card">
        <h2>جست‌وجو در فضای کاری</h2>
        <p>مشتری، تیکت، کالا یا شماره فاکتور را در محدوده دسترسی خودت پیدا کن.</p>
        <form className="global-search-form" onSubmit={submit}>
          <label className="field">
            <span>عبارت جست‌وجو</span>
            <input value={query} onChange={event => setQuery(event.target.value)} minLength={2} maxLength={80} placeholder="مثلاً نام مشتری یا شماره فاکتور" required />
          </label>
          <button className="form-submit" type="submit" disabled={busy || query.trim().length < 2}>
            {busy ? "در حال جست‌وجو..." : "جست‌وجو"}
          </button>
        </form>
        {error ? <p className="form-message error" role="alert">{error}</p> : null}
      </section>
      {searched ? (
        <section className="global-search-results" aria-live="polite">
          <div className="business-section-heading"><div><h2>نتایج جست‌وجو</h2><p>{items.length.toLocaleString("fa-IR")} نتیجه در داده‌های قابل دسترس</p></div></div>
          {items.length ? (
            <div className="global-search-list">
              {items.map(item => (
                <Link className="global-search-result" href={item.href} key={`${item.type}-${item.id}`}>
                  <span className="global-search-type">{labels[item.type]}</span>
                  <span className="global-search-copy"><strong>{item.title}</strong><small>{item.detail}</small></span>
                  <span aria-hidden="true">←</span>
                </Link>
              ))}
            </div>
          ) : <p className="form-message">نتیجه‌ای برای این عبارت پیدا نشد یا در محدوده مجوزهای شما نیست.</p>}
        </section>
      ) : null}
    </div>
  );
}
