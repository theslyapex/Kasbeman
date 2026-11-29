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
  debit: number | string;
  credit: number | string;
};
type DraftLine = { accountId: string; description: string; debit: string; credit: string };
type TrialBalanceRow = {
  account_id: string;
  account_code: string;
  account_name: string;
  account_type: string;
  normal_balance: string;
  debit_total: string | number;
  credit_total: string | number;
  balance_debit: string | number;
  balance_credit: string | number;
};

type Props = {
  businessId: string;
  accounts: Account[];
  entries: JournalEntry[];
  lines: JournalLine[];
  trialBalance: TrialBalanceRow[];
  canRead: boolean;
  canManage: boolean;
  canPost: boolean;
};

const emptyLine = (): DraftLine => ({ accountId: "", description: "", debit: "", credit: "" });
const warningThresholdMinor = 100_000_000_00BigInt(0); // 1 billion IRR, expressed in hundredths.

function decimalToMinorUnits(value: string | number): bigint {
  const normalized = String(value ?? "0").trim();
  const match = /^([0-9]+)(?:\.([0-9]{1,2}))?$/.exec(normalized);
  if (!match) return BigInt(0);
  return BigInt(match[1]) * BigInt(100) + BigInt(((match[2] ?? "") + "00").slice(0, 2));
}

function formatMinorUnits(value: bigint): string {
  const whole = value / BigInt(100);
  const fraction = value % BigInt(100);
  const formatted = new Intl.NumberFormat("fa-IR").format(whole);
  return fraction === BigInt(0) ? formatted : formatted + "." + fraction.toString().padStart(2, "0");
}

function money(value: string | number | bigint): string {
  const minor = typeof value === "bigint" ? value : decimalToMinorUnits(value);
  return formatMinorUnits(minor) + " ریال";
}

function dateLabel(value: string): string {
  const parsed = new Date(value.length === 10 ? value + "T12:00:00" : value);
  return new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium" }).format(parsed);
}

export function AccountingPanel(props: Props) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [result, setResult] = useState<{ error?: string; notice?: string }>({});
  const [lines, setLines] = useState<DraftLine[]>([emptyLine(), emptyLine()]);
  const [warningsAccepted, setWarningsAccepted] = useState(false);

  const accountById = useMemo(
    () => new Map(props.accounts.map((account) => [account.id, account])),
    [props.accounts],
  );
  const debitTotal = lines.reduce((sum, line) => sum + decimalToMinorUnits(line.debit || "0"), BigInt(0));
  const creditTotal = lines.reduce((sum, line) => sum + decimalToMinorUnits(line.credit || "0"), BigInt(0));
  const balanced = debitTotal > BigInt(0) && debitTotal === creditTotal;
  const reportDebitTotal = props.trialBalance.reduce((sum, row) => sum + decimalToMinorUnits(row.debit_total), BigInt(0));
  const reportCreditTotal = props.trialBalance.reduce((sum, row) => sum + decimalToMinorUnits(row.credit_total), BigInt(0));
  const reportBalanced = reportDebitTotal === reportCreditTotal;

  const warnings = useMemo(() => {
    const current: string[] = [];
    const repeated = new Set<string>();
    const seen = new Set<string>();

    lines.forEach((line, index) => {
      const debit = decimalToMinorUnits(line.debit || "0");
      const credit = decimalToMinorUnits(line.credit || "0");
      if (line.accountId && (debit > BigInt(0) || credit > BigInt(0))) {
        const side = debit > BigInt(0) ? "debit" : "credit";
        const key = line.accountId + ":" + side;
        if (seen.has(key)) repeated.add(key);
        seen.add(key);
        if (!line.description.trim()) {
          current.push("شرح ردیف " + (index + 1).toLocaleString("fa-IR") + " خالی است؛ برای پیگیری حسابرسی شرح دقیق بنویسید.");
        }
        if (debit > warningThresholdMinor || credit > warningThresholdMinor) {
          current.push("مبلغ ردیف " + (index + 1).toLocaleString("fa-IR") + " از آستانه هشدار یک میلیارد ریال بیشتر است؛ تعداد صفرها و واحد پول را بررسی کنید.");
        }
      }
      if (debit > BigInt(0) && credit > BigInt(0)) {
        current.push("ردیف " + (index + 1).toLocaleString("fa-IR") + " هم‌زمان بدهکار و بستانکار دارد.");
      }
    });

    if (repeated.size) current.push("یک حساب در چند ردیف با ماهیت یکسان تکرار شده است؛ از تجمیع یا صحت تفکیک ردیف‌ها مطمئن شوید.");
    if (debitTotal !== creditTotal) current.push("جمع بدهکار و بستانکار برابر نیست؛ این پیش‌نویس قابل ثبت قطعی نخواهد بود.");
    if (debitTotal === BigInt(0) || creditTotal === BigInt(0)) current.push("سند فاقد مبلغ معتبر در یکی از دو سمت است.");
    return current;
  }, [lines, debitTotal, creditTotal]);

  function changeLine(index: number, patch: Partial<DraftLine>) {
    setWarningsAccepted(false);
    setResult({});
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
        debit: line.debit || "0",
        credit: line.credit || "0",
      })),
    };

    if (warnings.length > 0 && !warningsAccepted) {
      setResult({ error: "پیش از ذخیره، هشدارهای حسابداری را بررسی و تأیید کنید. هشدارها با تأیید شما نادیده گرفته نمی‌شوند؛ فقط ثبت پیش‌نویس را ممکن می‌کنند." });
      return;
    }

    startTransition(async () => {
      const response = await createAccountingJournalDraftAction(input);
      setResult(response);
      if (response.notice) {
        setShowForm(false);
        setLines([emptyLine(), emptyLine()]);
        setWarningsAccepted(false);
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
      <p className="team-muted">مبالغ با دقت دو رقم اعشار و بدون محاسبات اعشاری شناور پردازش می‌شوند. کنترل نهایی تراز در دیتابیس انجام می‌شود.</p>
      <form className="customer-form" onSubmit={submitDraft}>
        <div className="customer-fields">
          <label className="field"><span>شماره سند</span><input name="entryNumber" required maxLength={40} placeholder="مثلاً JV-1001" dir="ltr" /></label>
          <label className="field"><span>تاریخ سند</span><input name="entryDate" type="date" defaultValue={new Date().toISOString().slice(0, 10)} required /></label>
          <label className="field customer-field-wide"><span>شرح سند</span><input name="description" required minLength={2} maxLength={1000} placeholder="شرح روشن رویداد مالی" /></label>
        </div>

        <div className="accounting-lines-heading"><h3>ردیف‌های سند</h3><button type="button" className="signout-button" onClick={() => { setWarningsAccepted(false); setLines((current) => current.length < 100 ? [...current, emptyLine()] : current); }} disabled={lines.length >= 100}>+ افزودن ردیف</button></div>
        {lines.map((line, index) => <div className="accounting-line-row" key={index}>
          <label className="field"><span>حساب</span><select value={line.accountId} onChange={(event) => changeLine(index, { accountId: event.target.value })} required>
            <option value="">انتخاب سرفصل</option>
            {props.accounts.map((account) => <option key={account.id} value={account.id}>{account.account_code} · {account.name}</option>)}
          </select></label>
          <label className="field"><span>شرح ردیف</span><input value={line.description} onChange={(event) => changeLine(index, { description: event.target.value })} maxLength={500} /></label>
          <label className="field"><span>بدهکار (ریال)</span><input type="number" min="0" step="0.01" inputMode="decimal" value={line.debit} onChange={(event) => changeLine(index, { debit: event.target.value, credit: event.target.value ? "0" : line.credit })} /></label>
          <label className="field"><span>بستانکار (ریال)</span><input type="number" min="0" step="0.01" inputMode="decimal" value={line.credit} onChange={(event) => changeLine(index, { credit: event.target.value, debit: event.target.value ? "0" : line.debit })} /></label>
          {lines.length > 2 ? <button type="button" className="signout-button accounting-remove-line" onClick={() => { setWarningsAccepted(false); setLines((current) => current.filter((_, i) => i !== index)); }}>حذف ردیف</button> : null}
        </div>)}

        <div className="accounting-totals">
          <span>جمع بدهکار: <strong>{money(debitTotal)}</strong></span>
          <span>جمع بستانکار: <strong>{money(creditTotal)}</strong></span>
          <span className={balanced ? "accounting-balanced" : "accounting-unbalanced"}>{balanced ? "تراز برقرار است" : "سند هنوز تراز نیست"}</span>
        </div>

        {warnings.length > 0 ? <div className="accounting-warning-panel" role="status">
          <strong>هشدارهای کنترلی قبل از ذخیره</strong>
          <ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
          <label className="accounting-warning-ack">
            <input type="checkbox" checked={warningsAccepted} onChange={(event) => setWarningsAccepted(event.target.checked)} />
            هشدارها را خوانده‌ام و با ذخیره پیش‌نویس، مسئولیت بررسی آن‌ها را می‌پذیرم.
          </label>
        </div> : null}

        <button className="form-submit" type="submit" disabled={busy || props.accounts.length === 0}>{busy ? "در حال ثبت..." : "ذخیره پیش‌نویس"}</button>
      </form>
    </section> : null}

    {props.canRead ? <section className="team-card accounting-report-card">
      <div className="customer-list-heading"><div><h2>تراز آزمایشی</h2><p>خلاصه گردش حساب‌ها بر اساس اسناد قطعی‌شده</p></div></div>
      <div className="accounting-report-summary">
        <span>جمع گردش بدهکار <strong>{money(reportDebitTotal)}</strong></span>
        <span>جمع گردش بستانکار <strong>{money(reportCreditTotal)}</strong></span>
        <span className={reportBalanced ? "accounting-balanced" : "accounting-unbalanced"}>{reportBalanced ? "تراز گزارش برقرار است" : "مغایرت در تراز گزارش"}</span>
      </div>
      <div className="accounting-trial-balance">
        <div className="accounting-trial-row accounting-trial-head"><span>کد و نام حساب</span><span>گردش بدهکار</span><span>گردش بستانکار</span><span>مانده بدهکار</span><span>مانده بستانکار</span></div>
        {props.trialBalance.map((row) => <div className="accounting-trial-row" key={row.account_id}>
          <span><b>{row.account_code}</b> · {row.account_name}</span>
          <span>{money(row.debit_total)}</span>
          <span>{money(row.credit_total)}</span>
          <span>{money(row.balance_debit)}</span>
          <span>{money(row.balance_credit)}</span>
        </div>)}
        {props.trialBalance.length === 0 ? <p className="team-muted customer-empty">برای نمایش تراز، ابتدا اسناد حسابداری قطعی‌شده ثبت کنید.</p> : null}
      </div>
    </section> : null}

    {props.canRead ? <section className="team-card accounting-list-card">
      <div className="customer-list-heading"><div><h2>دفتر اسناد</h2><p>آخرین اسناد حسابداری ثبت‌شده در این کسب‌وکار</p></div></div>
      <div className="accounting-entry-list">
        {props.entries.map((entry) => {
          const entryLines = props.lines.filter((line) => line.journal_entry_id === entry.id);
          const debit = entryLines.reduce((sum, line) => sum + decimalToMinorUnits(line.debit), BigInt(0));
          const credit = entryLines.reduce((sum, line) => sum + decimalToMinorUnits(line.credit), BigInt(0));
          return <article className="accounting-entry" key={entry.id}>
            <div className="accounting-entry-top">
              <div><strong>{entry.entry_number}</strong><span>{dateLabel(entry.entry_date)} · {entry.description}</span></div>
              <span className={"customer-status " + (entry.status === "posted" ? "accounting-posted" : "accounting-draft")}>{entry.status === "posted" ? "قطعی‌شده" : "پیش‌نویس"}</span>
            </div>
            <div className="accounting-entry-lines">
              {entryLines.map((line) => <div className="accounting-entry-line" key={line.id}>
                <span>{line.line_number.toLocaleString("fa-IR")} · {accountById.get(line.account_id)?.name ?? "حساب"}</span>
                <span>بدهکار: {money(line.debit)}</span>
                <span>بستانکار: {money(line.credit)}</span>
              </div>)}
            </div>
            <div className="accounting-entry-bottom">
              <span>جمع بدهکار: <strong>{money(debit)}</strong></span>
              <span>جمع بستانکار: <strong>{money(credit)}</strong></span>
              {entry.status === "draft" && props.canPost ? <button type="button" className="form-submit compact-submit" disabled={busy || debit <= BigInt(0) || debit !== credit} onClick={() => postEntry(entry.id)}>ثبت قطعی سند</button> : null}
            </div>
          </article>;
        })}
        {props.entries.length === 0 ? <p className="team-muted customer-empty">هنوز سند حسابداری ثبت نشده است.</p> : null}
      </div>
    </section> : <section className="team-card customer-no-read"><h2>مجوز مشاهده اسناد حسابداری فعال نیست</h2><p>برای مشاهده دفتر اسناد، مجوز finance.journals.read لازم است.</p></section>}
  </div>;
}
