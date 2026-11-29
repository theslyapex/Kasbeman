"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createSaleDraftAction, confirmSaleAction, type SalesActionResult } from "@/app/actions/sales";

type Branch = { id: string; name: string };
type Warehouse = { id: string; branch_id: string; name: string; status: string };
type Product = { id: string; name: string; sku: string | null; product_type: "goods" | "service"; sale_price: number };
type Customer = { id: string; name: string };
type Sale = { id: string; sale_number: string; customer_name: string | null; status: "draft" | "confirmed" | "cancelled"; subtotal: number; discount_total: number; tax_total: number; grand_total: number; created_at: string };
type DraftItem = { productId: string; quantity: string; discount: string; tax: string };

export function SalesPanel(props: {
  businessId: string; branches: Branch[]; warehouses: Warehouse[]; products: Product[];
  customers: Customer[]; sales: Sale[]; canRead: boolean; canManage: boolean; canStockManage: boolean;
}) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [branchId, setBranchId] = useState(props.branches[0]?.id ?? "");
  const [warehouseId, setWarehouseId] = useState(props.warehouses.find(w => w.branch_id === (props.branches[0]?.id ?? "") && w.status === "active")?.id ?? "");
  const [items, setItems] = useState<DraftItem[]>([{ productId: "", quantity: "1", discount: "0", tax: "0" }]);
  const [result, setResult] = useState<SalesActionResult>({});
  const activeWarehouses = props.warehouses.filter(w => w.branch_id === branchId && w.status === "active");
  const selectedProducts = useMemo(() => new Map(props.products.map(p => [p.id, p])), [props.products]);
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
          <label className="field"><span>شعبه</span><select value={branchId} onChange={e => {const id=e.target.value;setBranchId(id);setWarehouseId(props.warehouses.find(w=>w.branch_id===id&&w.status==="active")?.id??"");}} required>{props.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="field"><span>انبار</span><select value={warehouseId} onChange={e => setWarehouseId(e.target.value)} required>{activeWarehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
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
      </article>)}
      {props.sales.length === 0 ? <p className="team-muted customer-empty">هنوز فاکتوری ثبت نشده است.</p> : null}</div>
    </section> : <section className="team-card customer-no-read"><h2>مجوز مشاهده فاکتورها فعال نیست</h2><p>برای مشاهده فاکتورها مجوز sales.invoices.read لازم است.</p></section>}
  </div>;
}
