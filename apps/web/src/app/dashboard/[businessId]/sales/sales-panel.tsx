"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createSaleDraftAction, confirmSaleAction, recordCustomerReceiptAction, reverseCustomerReceiptAction, type SalesActionResult } from "@/app/actions/sales";

type Branch = { id: string; name: string };
type Warehouse = { id: string; branch_id: string; name: string; status: string };
type Product = { id: string; name: string; sku: string | null; product_type: "goods" | "service"; sale_price: number };
type Customer = { id: string; name: string };
type Sale = { id: string; sale_number: string; customer_id: string | null; customer_name: string | null; status: "draft" | "confirmed" | "cancelled"; subtotal: number; discount_total: number; tax_total: number; grand_total: number; created_at: string };
type DraftItem = { productId: string; quantity: string; discount: string; tax: string };
type Balance = { sale_id: string; grand_total: number; total_received: number; balance_due: number };
type Receipt = { id: string; sale_id: string; amount: number; payment_method: string; reference: string | null; notes: string | null; received_at: string };
type Reversal = { receipt_id: string; reason: string; reversed_at: string };

export function SalesPanel(props: {
  businessId: string; branches: Branch[]; warehouses: Warehouse[]; products: Product[];
  customers: Customer[]; sales: Sale[]; canRead: boolean; canManage: boolean; canStockManage: boolean;
  canReadPayments: boolean; canManagePayments: boolean; balances: Balance[]; receipts: Receipt[]; reversals: Reversal[];
}) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [paymentSaleId, setPaymentSaleId] = useState<string | null>(null);
  const [paymentIdempotencyKey, setPaymentIdempotencyKey] = useState<string | null>(null);
  const [branchId, setBranchId] = useState(props.branches[0]?.id ?? "");
  const [warehouseId, setWarehouseId] = useState(props.warehouses.find(w => w.branch_id === (props.branches[0]?.id ?? "") && w.status === "active")?.id ?? "");
  const [items, setItems] = useState<DraftItem[]>([{ productId: "", quantity: "1", discount: "0", tax: "0" }]);
  const [result, setResult] = useState<SalesActionResult>({});
  const activeWarehouses = props.warehouses.filter(w => w.branch_id === branchId && w.status === "active");
  const selectedProducts = useMemo(() => new Map(props.products.map(p => [p.id, p])), [props.products]);
  const balances = useMemo(() => new Map(props.balances.map(b => [b.sale_id, b])), [props.balances]);
  const reversals = useMemo(() => new Map(props.reversals.map(r => [r.receipt_id, r])), [props.reversals]);
  const receiptsBySale = useMemo(() => {
    const grouped = new Map<string, Receipt[]>();
    for (const receipt of props.receipts) grouped.set(receipt.sale_id, [...(grouped.get(receipt.sale_id) ?? []), receipt]);
    return grouped;
  }, [props.receipts]);
  const total = items.reduce((sum, item) => {
    const product = selectedProducts.get(item.productId);
    const raw = Number(item.quantity || 0) * Number(product?.sale_price ?? 0);
    return sum + raw - Number(item.discount || 0) + Number(item.tax || 0);
  }, 0);
  const fmt = (n: number) => new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }).format(n);
  const money = (n: number) => fmt(n) + " ریال";
  const date = (v: string) => new Intl.DateTimeFormat("fa-IR", { dateStyle: "short" }).format(new Date(v));

  function changeItem(index: number, patch: Partial<DraftItem>) {
    setItems(current => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const customerId = String(data.get("customerId") ?? "");
    const input = {
      businessId: props.businessId, branchId, warehouseId,
      saleNumber: String(data.get("saleNumber") ?? ""),
      customerId: customerId || null,
      customerName: String(data.get("customerName") ?? ""),
      notes: String(data.get("notes") ?? ""),
      items: items.map(item => ({
        product_id: item.productId, quantity: Number(item.quantity),
        discount_amount: Number(item.discount || 0), tax_amount: Number(item.tax || 0),
      })),
    };
    startTransition(async () => {
      const response = await createSaleDraftAction(input);
      setResult(response);
      if (response.notice) { setShowForm(false); setItems([{ productId: "", quantity: "1", discount: "0", tax: "0" }]); router.refresh(); }
    });
  }

  function confirm(saleId: string) {
    startTransition(async () => {
      const response = await confirmSaleAction({ businessId: props.businessId, saleId });
      setResult(response);
      if (response.notice) router.refresh();
    });
  }

  function submitReceipt(event: FormEvent<HTMLFormElement>, saleId: string) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      const response = await recordCustomerReceiptAction({
        businessId: props.businessId, saleId, amount: Number(data.get("amount")),
        paymentMethod: String(data.get("paymentMethod")),
        idempotencyKey: paymentIdempotencyKey ?? crypto.randomUUID(), reference: String(data.get("reference") ?? ""),
        notes: String(data.get("notes") ?? ""),
      });
      setResult(response);
      if (response.notice) { setPaymentSaleId(null); setPaymentIdempotencyKey(null); router.refresh(); }
    });
  }

  function submitReversal(event: FormEvent<HTMLFormElement>, receiptId: string) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(async () => {
      const response = await reverseCustomerReceiptAction({
        businessId: props.businessId, receiptId, reason: String(data.get("reason") ?? ""),
      });
      setResult(response);
      if (response.notice) router.refresh();
    });
  }

  return <div className="customer-workspace">
    {result.error ? <p className="form-message error" role="alert">{result.error}</p> : null}
    {result.notice ? <p className="form-message notice" role="status">{result.notice}</p> : null}
    <section className="customer-toolbar">
      <div><strong>{props.sales.length.toLocaleString("fa-IR")} فاکتور اخیر</strong><span> · پیش‌نویس و فاکتورهای تأییدشده</span></div>
      {props.canManage ? <button className="form-submit compact-submit" type="button" onClick={() => setShowForm(v => !v)}>{showForm ? "بستن فرم" : "+ فاکتور جدید"}</button> : null}
    </section>
    {showForm && props.canManage ? <section className="team-card customer-form-card">
      <h2>ایجاد پیش‌نویس فاکتور</h2>
      <form className="customer-form" onSubmit={submit}>
        <div className="customer-fields">
          <label className="field"><span>شماره فاکتور</span><input name="saleNumber" required maxLength={40} placeholder="مثلاً INV-1001" dir="ltr" /></label>
          <label className="field"><span>شعبه</span><select name="branchId" value={branchId} onChange={e => {const id=e.target.value;setBranchId(id);setWarehouseId(props.warehouses.find(w=>w.branch_id===id&&w.status==="active")?.id??"");}} required>{props.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="field"><span>انبار</span><select name="warehouseId" value={warehouseId} onChange={e => setWarehouseId(e.target.value)} required>{activeWarehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          <label className="field"><span>مشتری (اختیاری)</span><select name="customerId" defaultValue=""><option value="">بدون انتخاب مشتری</option>{props.customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="field"><span>نام مشتری مهمان (اختیاری)</span><input name="customerName" maxLength={180} /></label>
          <label className="field customer-field-wide"><span>یادداشت</span><textarea name="notes" rows={2} maxLength={2000} /></label>
        </div>
        <div className="invoice-items-heading"><h3>اقلام فاکتور</h3><button type="button" className="signout-button" onClick={() => setItems(v => [...v, { productId: "", quantity: "1", discount: "0", tax: "0" }])}>+ افزودن قلم</button></div>
        {items.map((item, index) => {
          const product = selectedProducts.get(item.productId);
          const line = Number(item.quantity || 0) * Number(product?.sale_price ?? 0) - Number(item.discount || 0) + Number(item.tax || 0);
          return <div className="invoice-item-row" key={index}>
            <label className="field"><span>کالا یا خدمت</span><select value={item.productId} onChange={e => changeItem(index, { productId: e.target.value })} required><option value="">انتخاب</option>{props.products.map(p => <option key={p.id} value={p.id}>{p.name}{p.sku ? " · " + p.sku : ""}</option>)}</select></label>
            <label className="field"><span>تعداد</span><input type="number" min="0.001" step="0.001" value={item.quantity} onChange={e => changeItem(index, { quantity: e.target.value })} required /></label>
            <label className="field"><span>تخفیف (ریال)</span><input type="number" min="0" step="1" value={item.discount} onChange={e => changeItem(index, { discount: e.target.value })} /></label>
            <label className="field"><span>مالیات (ریال)</span><input type="number" min="0" step="1" value={item.tax} onChange={e => changeItem(index, { tax: e.target.value })} /></label>
            <div className="invoice-line-total"><span>مبلغ قلم</span><strong>{money(line)}</strong>{items.length > 1 ? <button type="button" className="signout-button" onClick={() => setItems(v => v.filter((_, i) => i !== index))}>حذف قلم</button> : null}</div>
          </div>;
        })}
        <div className="invoice-total"><span>جمع کل تقریبی</span><strong>{money(total)}</strong></div>
        <button className="form-submit" type="submit" disabled={busy || !warehouseId || props.products.length === 0}>{busy ? "در حال ثبت..." : "ذخیره پیش‌نویس"}</button>
      </form>
    </section> : null}
    {props.canRead ? <section className="team-card customer-list-card">
      <div className="customer-list-heading"><div><h2>فاکتورها</h2><p>آخرین اسناد فروش این کسب‌وکار</p></div></div>
      <div className="product-list">{props.sales.map(s => <article className="product-row" key={s.id}>
        <div className="product-main"><strong>{s.sale_number}</strong><span>{s.customer_name || "مشتری ثبت‌نشده"} · {date(s.created_at)}</span></div>
        <div className="product-prices"><span>مبلغ: {money(Number(s.grand_total))}</span><span>تخفیف: {money(Number(s.discount_total))}</span></div>
        <div className="team-actions"><span className="customer-status">{s.status === "draft" ? "پیش‌نویس" : s.status === "confirmed" ? "تأییدشده" : "لغوشده"}</span>
          {s.status === "draft" && props.canManage && props.canStockManage ? <button type="button" className="form-submit compact-submit" disabled={busy} onClick={() => confirm(s.id)}>تأیید و کسر موجودی</button> : null}
        </div>
        {s.status === "confirmed" && s.customer_id && props.canReadPayments ? <div className="invoice-finance">
          <div className="invoice-finance-summary">
            <span>دریافتی: <strong>{money(Number(balances.get(s.id)?.total_received ?? 0))}</strong></span>
            <span>مانده: <strong>{money(Number(balances.get(s.id)?.balance_due ?? s.grand_total))}</strong></span>
          </div>
          {props.canManagePayments && Number(balances.get(s.id)?.balance_due ?? s.grand_total) > 0 ? <button className="signout-button" type="button" onClick={() => { setPaymentSaleId(v => v === s.id ? null : s.id); setPaymentIdempotencyKey(crypto.randomUUID()); }}>ثبت دریافت وجه</button> : null}
          {paymentSaleId === s.id && props.canManagePayments ? <form className="receipt-form" onSubmit={e => submitReceipt(e, s.id)}>
            <label className="field"><span>مبلغ دریافتی (ریال)</span><input name="amount" type="number" min="0.01" step="0.01" max={Number(balances.get(s.id)?.balance_due ?? s.grand_total)} required /></label>
            <label className="field"><span>روش پرداخت</span><select name="paymentMethod" defaultValue="cash"><option value="cash">نقدی</option><option value="card">کارت‌خوان</option><option value="bank_transfer">انتقال بانکی</option><option value="cheque">چک</option><option value="other">سایر</option></select></label>
            <label className="field"><span>شماره پیگیری (اختیاری)</span><input name="reference" maxLength={120} /></label>
            <label className="field"><span>یادداشت (اختیاری)</span><input name="notes" maxLength={1000} /></label>
            <button className="form-submit compact-submit" type="submit" disabled={busy}>ثبت دریافت</button>
          </form> : null}
          {(receiptsBySale.get(s.id) ?? []).map(receipt => {
            const reversal = reversals.get(receipt.id);
            return <div className="receipt-row" key={receipt.id}>
              <span>{money(Number(receipt.amount))} · {({cash:"نقدی",card:"کارت‌خوان",bank_transfer:"انتقال بانکی",cheque:"چک",other:"سایر"} as Record<string,string>)[receipt.payment_method] ?? receipt.payment_method}</span>
              <span>{date(receipt.received_at)}{receipt.reference ? " · " + receipt.reference : ""}</span>
              {reversal ? <span className="customer-status">برگشت‌شده: {reversal.reason}</span> : props.canManagePayments ? <details className="receipt-reversal"><summary>برگشت دریافت</summary><form onSubmit={e => submitReversal(e, receipt.id)}><input name="reason" minLength={3} maxLength={500} placeholder="علت برگشت دریافت" required /><button className="signout-button" type="submit" disabled={busy}>ثبت برگشت</button></form></details> : null}
            </div>;
          })}
        </div> : null}
      </article>)}
      {props.sales.length === 0 ? <p className="team-muted customer-empty">هنوز فاکتوری ثبت نشده است.</p> : null}</div>
    </section> : <section className="team-card customer-no-read"><h2>مجوز مشاهده فاکتورها فعال نیست</h2><p>برای مشاهده فاکتورها مجوز sales.invoices.read لازم است.</p></section>}
  </div>;
}
