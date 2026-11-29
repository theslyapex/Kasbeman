"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  createCustomerAction,
  setCustomerStatusAction,
  updateCustomerAction,
  type CustomerActionResult,
} from "@/app/actions/customers";

type Customer = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  company_name: string | null;
  address: string | null;
  notes: string | null;
  status: "active" | "archived";
};

type CustomerSale = { id: string; customer_id: string | null; sale_number: string; status: string; grand_total: number; created_at: string };
type CustomerBalance = { sale_id: string; customer_id: string; grand_total: number; total_received: number; balance_due: number };
type CustomerReceipt = { id: string; sale_id: string; amount: number; payment_method: string; reference: string | null; received_at: string };
type CustomerReversal = { receipt_id: string; amount: number; reason: string; reversed_at: string };

type CustomerFormValues = {
  name: string;
  phone: string;
  email: string;
  companyName: string;
  address: string;
  notes: string;
};

const emptyValues: CustomerFormValues = {
  name: "", phone: "", email: "", companyName: "", address: "", notes: "",
};

function formValues(form: HTMLFormElement): CustomerFormValues {
  const data = new FormData(form);
  return {
    name: String(data.get("name") ?? ""),
    phone: String(data.get("phone") ?? ""),
    email: String(data.get("email") ?? ""),
    companyName: String(data.get("companyName") ?? ""),
    address: String(data.get("address") ?? ""),
    notes: String(data.get("notes") ?? ""),
  };
}

export function CustomersPanel(props: {
  businessId: string;
  customers: Customer[];
  canRead: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canArchive: boolean;
  canReadInvoices: boolean;
  canReadFinance: boolean;
  sales: CustomerSale[];
  balances: CustomerBalance[];
  receipts: CustomerReceipt[];
  reversals: CustomerReversal[];
}) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [result, setResult] = useState<CustomerActionResult>({});
  const [query, setQuery] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const salesByCustomer = useMemo(() => {
    const grouped = new Map<string, CustomerSale[]>();
    for (const sale of props.sales) if (sale.customer_id) grouped.set(sale.customer_id, [...(grouped.get(sale.customer_id) ?? []), sale]);
    return grouped;
  }, [props.sales]);
  const balancesBySale = useMemo(() => new Map(props.balances.map(balance => [balance.sale_id, balance])), [props.balances]);
  const receiptsBySale = useMemo(() => {
    const grouped = new Map<string, CustomerReceipt[]>();
    for (const receipt of props.receipts) grouped.set(receipt.sale_id, [...(grouped.get(receipt.sale_id) ?? []), receipt]);
    return grouped;
  }, [props.receipts]);
  const reversalsByReceipt = useMemo(() => new Map(props.reversals.map(reversal => [reversal.receipt_id, reversal])), [props.reversals]);

  const visible = useMemo(() => props.customers.filter((customer) => {
    if (customer.status !== (showArchived ? "archived" : "active")) return false;
    const q = query.trim().toLocaleLowerCase();
    if (!q) return true;
    return [customer.name, customer.phone, customer.email, customer.company_name]
      .some((value) => value?.toLocaleLowerCase().includes(q));
  }), [props.customers, query, showArchived]);

  function run(action: () => Promise<CustomerActionResult>, after?: () => void) {
    startTransition(async () => {
      const response = await action();
      setResult(response);
      if (response.notice) {
        after?.();
        router.refresh();
      }
    });
  }

  function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = formValues(form);
    run(
      () => createCustomerAction({ businessId: props.businessId, ...values }),
      () => { form.reset(); setShowCreate(false); },
    );
  }

  function updateCustomer(event: FormEvent<HTMLFormElement>, customerId: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = formValues(form);
    run(
      () => updateCustomerAction({ businessId: props.businessId, customerId, ...values }),
      () => setEditingId(null),
    );
  }

  function changeStatus(customer: Customer) {
    const nextStatus = customer.status === "active" ? "archived" : "active";
    const message = nextStatus === "archived"
      ? `پرونده «${customer.name}» بایگانی شود؟ سوابق آن حفظ خواهد شد.`
      : `پرونده «${customer.name}» دوباره فعال شود؟`;
    if (!window.confirm(message)) return;
    run(() => setCustomerStatusAction({
      businessId: props.businessId,
      customerId: customer.id,
      status: nextStatus,
    }));
  }

  return (
    <div className="customer-workspace">
      {result.error ? <p className="form-message error" role="alert">{result.error}</p> : null}
      {result.notice ? <p className="form-message notice" role="status">{result.notice}</p> : null}

      <section className="customer-toolbar">
        <div>
          <strong>{props.canRead ? `${visible.length} مشتری در این فهرست` : "دسترسی ثبت مشتری فعال است"}</strong>
          <span>{showArchived ? " · پرونده‌های بایگانی‌شده" : " · پرونده‌های فعال"}</span>
        </div>
        <div className="customer-toolbar-actions">
          {props.canArchive ? (
            <button type="button" className="secondary-action" disabled={busy}
              onClick={() => { setShowArchived((value) => !value); setResult({}); }}>
              {showArchived ? "نمایش مشتریان فعال" : "آرشیو مشتریان"}
            </button>
          ) : null}
          {props.canCreate ? (
            <button type="button" className="form-submit compact-submit"
              onClick={() => setShowCreate((value) => !value)}>
              {showCreate ? "بستن فرم" : "+ مشتری جدید"}
            </button>
          ) : null}
        </div>
      </section>

      {showCreate && props.canCreate ? (
        <section className="team-card customer-form-card">
          <h2>ثبت پرونده مشتری</h2>
          <form className="customer-form" onSubmit={createCustomer}>
            <CustomerFields values={emptyValues} />
            <button className="form-submit" type="submit" disabled={busy}>
              {busy ? "در حال ثبت..." : "ثبت مشتری"}
            </button>
          </form>
        </section>
      ) : null}

      {props.canRead ? (
        <section className="team-card customer-list-card">
          <div className="customer-list-heading">
            <div><h2>{showArchived ? "آرشیو مشتریان" : "فهرست مشتریان"}</h2><p>جست‌وجو در نام، شماره تماس، ایمیل و نام شرکت</p></div>
            <input aria-label="جست‌وجوی مشتری" placeholder="جست‌وجوی مشتری..." value={query}
              onChange={(event) => setQuery(event.target.value)} />
          </div>
          <div className="customer-list">
            {visible.map((customer) => (
              <article className="customer-card" key={customer.id}>
                {editingId === customer.id ? (
                  <form className="customer-form" onSubmit={(event) => updateCustomer(event, customer.id)}>
                    <CustomerFields values={{
                      name: customer.name,
                      phone: customer.phone ?? "",
                      email: customer.email ?? "",
                      companyName: customer.company_name ?? "",
                      address: customer.address ?? "",
                      notes: customer.notes ?? "",
                    }} />
                    <div className="customer-card-actions">
                      <button className="form-submit compact-submit" type="submit" disabled={busy}>ذخیره تغییرات</button>
                      <button className="secondary-action" type="button" onClick={() => setEditingId(null)}>انصراف</button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="customer-card-heading">
                      <div>
                        <span className="customer-avatar">{customer.name.trim().slice(0, 1) || "م"}</span>
                        <div><h3>{customer.name}</h3><small>{customer.company_name || "مشتری حقیقی"}</small></div>
                      </div>
                      <span className={customer.status === "active" ? "customer-status" : "customer-status archived"}>
                        {customer.status === "active" ? "فعال" : "بایگانی‌شده"}
                      </span>
                    </div>
                    <div className="customer-contact-grid">
                      <div><small>شماره تماس</small><strong dir="auto">{customer.phone || "ثبت نشده"}</strong></div>
                      <div><small>ایمیل</small><strong dir="auto">{customer.email || "ثبت نشده"}</strong></div>
                    </div>
                    {customer.address ? <p className="customer-address">{customer.address}</p> : null}
                    {customer.notes ? <p className="customer-notes">{customer.notes}</p> : null}
                    {props.canReadInvoices ? (() => {
                      const customerSales = salesByCustomer.get(customer.id) ?? [];
                      const customerBalances = customerSales.map(sale => balancesBySale.get(sale.id)).filter((item): item is CustomerBalance => Boolean(item));
                      const totalSales = customerSales.reduce((sum, sale) => sum + Number(sale.grand_total), 0);
                      const totalReceived = customerBalances.reduce((sum, balance) => sum + Number(balance.total_received), 0);
                      const totalDue = customerBalances.reduce((sum, balance) => sum + Number(balance.balance_due), 0);
                      return <details className="customer-ledger">
                        <summary>گردش حساب و فاکتورها ({customerSales.length})</summary>
                        {props.canReadFinance ? <div className="customer-ledger-totals">
                          <span>مجموع فاکتورها <strong>{money(totalSales)}</strong></span>
                          <span>دریافتی خالص <strong>{money(totalReceived)}</strong></span>
                          <span>مانده بدهی <strong>{money(totalDue)}</strong></span>
                        </div> : null}
                        {customerSales.length ? <div className="customer-ledger-list">{customerSales.map(sale => {
                          const balance = balancesBySale.get(sale.id);
                          const receipts = receiptsBySale.get(sale.id) ?? [];
                          return <article className="customer-ledger-invoice" key={sale.id}>
                            <div><strong>فاکتور {sale.sale_number}</strong><small>{new Date(sale.created_at).toLocaleDateString("fa-IR")}</small></div>
                            <div><span>مبلغ: {money(Number(sale.grand_total))}</span>
                              {props.canReadFinance && balance ? <span>دریافتی: {money(Number(balance.total_received))} · مانده: {money(Number(balance.balance_due))}</span> : null}
                            </div>
                            {props.canReadFinance && receipts.length ? <details className="customer-ledger-receipts">
                              <summary>دریافت‌ها ({receipts.length})</summary>
                              {receipts.map(receipt => {
                                const reversal = reversalsByReceipt.get(receipt.id);
                                return <div key={receipt.id} className="customer-ledger-receipt">
                                  <span>{money(Number(receipt.amount))} · {({cash:"نقدی",card:"کارت‌خوان",bank_transfer:"انتقال بانکی",cheque:"چک",other:"سایر"} as Record<string,string>)[receipt.payment_method] ?? receipt.payment_method}</span>
                                  <small>{new Date(receipt.received_at).toLocaleDateString("fa-IR")}{receipt.reference ? " · " + receipt.reference : ""}</small>
                                  {reversal ? <small className="text-danger">برگشت شده: {reversal.reason}</small> : null}
                                </div>;
                              })}
                            </details> : null}
                          </article>;
                        })}</div> : <p className="team-muted">برای این مشتری فاکتور تأییدشده‌ای ثبت نشده است.</p>}
                      </details>;
                    })() : null}
                    <div className="customer-card-actions">
                      {props.canEdit ? <button type="button" className="secondary-action"
                        onClick={() => { setEditingId(customer.id); setResult({}); }}>ویرایش پرونده</button> : null}
                      {props.canArchive ? <button type="button" className="text-danger" disabled={busy}
                        onClick={() => changeStatus(customer)}>
                        {customer.status === "active" ? "بایگانی مشتری" : "بازگردانی مشتری"}
                      </button> : null}
                    </div>
                  </>
                )}
              </article>
            ))}
            {visible.length === 0 ? <p className="team-muted customer-empty">
              {showArchived ? "مشتری بایگانی‌شده‌ای پیدا نشد." : "هنوز مشتری‌ای ثبت نشده است."}
            </p> : null}
          </div>
        </section>
      ) : (
        <section className="team-card customer-no-read">
          <h2>مجوز مشاهده مشتریان فعال نیست</h2>
          <p>{props.canCreate
            ? "می‌توانی با مجوز ایجاد مشتری پرونده جدید ثبت کنی؛ برای دیدن فهرست، از مدیر کسب‌وکار بخواه مجوز crm.customers.read را به نقش تو اضافه کند."
            : "برای مشاهده فهرست مشتریان، از مدیر کسب‌وکار بخواه مجوز crm.customers.read را به نقش تو اضافه کند."}</p>
        </section>
      )}
    </div>
  );
}

function money(value: number) {
  return new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 }).format(value) + " ریال";
}

function CustomerFields({ values }: { values: CustomerFormValues }) {
  return (
    <div className="customer-fields">
      <label className="field"><span>نام مشتری *</span><input name="name" required minLength={2} maxLength={160} defaultValue={values.name} placeholder="نام و نام خانوادگی یا نام مجموعه" /></label>
      <label className="field"><span>شماره تماس</span><input name="phone" maxLength={32} defaultValue={values.phone} inputMode="tel" dir="ltr" /></label>
      <label className="field"><span>ایمیل</span><input name="email" type="email" maxLength={254} defaultValue={values.email} dir="ltr" /></label>
      <label className="field"><span>نام شرکت</span><input name="companyName" maxLength={160} defaultValue={values.companyName} /></label>
      <label className="field customer-field-wide"><span>نشانی</span><input name="address" maxLength={500} defaultValue={values.address} /></label>
      <label className="field customer-field-wide"><span>یادداشت</span><textarea name="notes" rows={3} maxLength={2000} defaultValue={values.notes} /></label>
    </div>
  );
}
