"use client";

import { FormEvent, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createAccountingJournalDraftAction,
  postAccountingJournalEntryAction,
} from "@/app/actions/accounting";

type Account = {
  id: string;
  account_code: string;
  name: string;
  account_type: string;
  normal_balance: string;
};
type JournalEntry = {
  id: string;
  entry_number: string;
  entry_date: string;
  description: string;
  status: "draft" | "posted";
  posted_at: string | null;
  created_at: string;
};
type JournalLine = {
  id: string;
  journal_entry_id: string;
  line_number: number;
  account_id: string;
  description: string | null;
  debit: number;
  credit: number;
};
type DraftLine = { accountId: string; description: string; debit: string; credit: string };

type Props = {
  businessId: string;
  accounts: Account[];
  entries: JournalEntry[];
  lines: JournalLine[];
  canRead: boolean;
  canManage: boolean;
  canPost: boolean;
};

const emptyLine = (): DraftLine => ({ accountId: "", description: "", debit: "", credit: "" });

export function AccountingPanel(props: Props) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [result, setResult] = useState<{ error?: string; notice?: string }>({});
  const [lines, setLines] = useState<DraftLine[]>([emptyLine(), emptyLine()]);
  const accountById = useMemo(() => new Map(props.accounts.map((account) => [account.id, account])), [props.accounts]);
  const fmt = (value: number) => new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }).format(value);
  const money = (value: number) => fmt(value) + " ریال";
  const date = (value: string) => new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium" }).format(new Date(value));
  const debitTotal = lines.reduce((sum, line) => sum + Number(line.debit || 0), 0);
  const creditTotal = lines.reduce((sum, line) => sum + Number(line.credit || 0), 0);
  const balanced = debitTotal > 0 && debitTotal === creditTotal;

  function changeLine(index: number, patch: Partial<DraftLine>) {
    setLines((current) => current.map((line, i) => i === index ? { ...line, ...patch } : line));
  }

  function submitDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = {
      businessId: props.businessId,
      entryNumber: String(data.get("entryNumber") ?? ""),
      entryDate: String(data.get("entryDate") ?? ""),
      description: String(data.get("description") ?? ""),
      lines: lines.map((line) => ({
        accountId: line.accountId,
        description: line.description,
        debit: Number(line.debit || 0),
        credit: Number(line.credit || 0),
      })),
    };
    startTransition(async () => {
      const response = await createAccountingJournalDraftAction(input);
      setResult(response);
      if (response.notice) {
        setShowForm(false);
        setLines([emptyLine(), emptyLine()]);
        router.refresh();
      }
    });
  }

  function postEntry(entryId: string) {
    startTransition(async () => {
      const response = await postAccountingJournalEntryAction({ businessId: props.businessId, entryId });
      setResult(response);
      if (response.notice) router.refresh();
    });
  }

  return <div className="accounting-workspace">
    {result.error ? <p className="form-message error" role="alert">{result.error}</p> : null}
    {result.notice ? <p className="form-message notice" role="status">{result.notice}</p> : null}

    <section className="customer-toolbar accounting-toolbar">
      <div><strong>{props.entries.length.toLocaleString("fa-IR")} سند اخیر</strong><span> · اسناد پیش‌نویس و قطعی‌شده</span></div>
      {props.canManage ? <button className="form-submit compact-submit" type="button" onClick={() => setShowForm((value) => !value)}>{showForm ? "بستن فرم" : "+ سند جدید"}</button> : null}
    </section>

    {showForm && props.canManage ? <section className="team-card accounting-form-card">
      <h2>ایجاد پیش‌نویس سند حسابداری</h2>
      <p className="team-muted">هر ردیف فقط می‌تواند بدهکار یا بستانکار باشد. تراز نهایی هنگام ثبت قطعی در سرور کنترل می‌شود.</p>
      <form className="customer-form" onSubmit={submitDraft}>
        <div className="customer-fields">
          <label className="field"><span>شماره سند</span><input name="entryNumber" required maxLength={40} placeholder="مثلاً JV-1001" dir="ltr" /></label>
          <label className="field"><span>تاریخ سند</span><input name="entryDate" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label>
          <label className="field customer-field-wide"><span>شرح سند</span><input name="description" required minLength={2} maxLength={1000} placeholder="شرح مختصر رویداد مالی" /></label>
        </div>

        <div className="accounting-lines-heading"><h3>ردیف‌های سند</h3><button type="button" className="signout-button" onClick={() => setLines((current) => current.length < 100 ? [...current, emptyLine()] : current)} disabled={lines.length >= 100}>+ افزودن ردیف</button></div>
        {lines.map((line, index) => <div className="accounting-line-row" key={index}>
          <label className="field"><span>حساب</span><select value={line.accountId} onChange={(event) => changeLine(index, { accountId: event.target.value })} required>
            <option value="">انتخاب سرفصل</option>
            {props.accounts.filter((account) => account.account_type && account.id).map((account) => <option key={account.id} value={account.id}>{account.account_code} · {account.name}</option>)}
          </select></label>
          <label className="field"><span>شرح ردیف</span><input value={line.description} onChange={(event) => changeLine(index, { description: event.target.value })} maxLength={500} /></label>
          <label className="field"><span>بدهکار (ریال)</span><input type="number" min="0" step="0.01" value={line.debit} onChange={(event) => changeLine(index, { debit: event.target.value, credit: event.target.value ? "0" : line.credit })} /></label>
          <label className="field"><span>بستانکار (ریال)</span><input type="number" min="0" step="0.01" value={line.credit} onChange={(event) => changeLine(index, { credit: event.target.value, debit: event.target.value ? "0" : line.debit })} /></label>
          {lines.length > 2 ? <button type="button" className="signout-button accounting-remove-line" onClick={() => setLines((current) => current.filter((_, i) => i !== index))}>حذف ردیف</button> : null}
        </div>)}

        <div className="accounting-totals">
          <span>جمع بدهکار: <strong>{money(debitTotal)}</strong></span>
          <span>جمع بستانکار: <strong>{money(creditTotal)}</strong></span>
          <span className={balanced ? "accounting-balanced" : "accounting-unbalanced"}>{balanced ? "تراز موقت برقرار است" : "سند هنوز تراز نیست"}</span>
        </div>
        <button className="form-submit" type="submit" disabled={busy || props.accounts.length === 0}>{busy ? "در حال ثبت..." : "ذخیره پیش‌نویس"}</button>
      </form>
    </section> : null}

    {props.canRead ? <section className="team-card accounting-list-card">
      <div className="customer-list-heading"><div><h2>دفتر اسناد</h2><p>آخرین اسناد حسابداری ثبت‌شده در این کسب‌وکار</p></div></div>
      <div className="accounting-entry-list">
        {props.entries.map((entry) => {
          const entryLines = props.lines.filter((line) => line.journal_entry_id === entry.id);
          const debit = entryLines.reduce((sum, line) => sum + Number(line.debit), 0);
          const credit = entryLines.reduce((sum, line) => sum + Number(line.credit), 0);
          return <article className="accounting-entry" key={entry.id}>
            <div className="accounting-entry-top">
              <div><strong>{entry.entry_number}</strong><span>{date(entry.entry_date)} · {entry.description}</span></div>
              <span className={"customer-status " + (entry.status === "posted" ? "accounting-posted" : "accounting-draft")}>{entry.status === "posted" ? "قطعی‌شده" : "پیش‌نویس"}</span>
            </div>
            <div className="accounting-entry-lines">
              {entryLines.map((line) => <div className="accounting-entry-line" key={line.id}>
                <span>{line.line_number.toLocaleString("fa-IR")} · {accountById.get(line.account_id)?.name ?? "حساب"}</span>
                <span>بدهکار: {money(Number(line.debit))}</span>
                <span>بستانکار: {money(Number(line.credit))}</span>
              </div>)}
            </div>
            <div className="accounting-entry-bottom">
              <span>جمع بدهکار: <strong>{money(debit)}</strong></span>
              <span>جمع بستانکار: <strong>{money(credit)}</strong></span>
              {entry.status === "draft" && props.canPost ? <button type="button" className="form-submit compact-submit" disabled={busy || debit <= 0 || debit !== credit} onClick={() => postEntry(entry.id)}>ثبت قطعی سند</button> : null}
            </div>
          </article>;
        })}
        {props.entries.length === 0 ? <p className="team-muted customer-empty">هنوز سند حسابداری ثبت نشده است.</p> : null}
      </div>
    </section> : <section className="team-card customer-no-read"><h2>مجوز مشاهده اسناد حسابداری فعال نیست</h2><p>برای مشاهده دفتر اسناد، مجوز finance.journals.read لازم است.</p></section>}
  </div>;
}
