"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createStockMovementAction, createWarehouseAction, setWarehouseActiveAction, type StockMovementResult } from "@/app/actions/inventory";

type Branch = { id: string; name: string };
type Warehouse = { id: string; branch_id: string; name: string; code: string; is_default: boolean; status: "active" | "inactive" | "archived" };
type Product = { id: string; name: string; sku: string | null; unit_name: string };
type Balance = { warehouse_id: string; product_id: string; quantity_on_hand: number };
type Movement = { id: string; movement_type: "in" | "out" | "transfer"; quantity: number; note: string | null; created_at: string; product_id: string; from_warehouse_id: string | null; to_warehouse_id: string | null };

export function InventoryPanel(props: {
  businessId: string; branches: Branch[]; warehouses: Warehouse[]; products: Product[];
  balances: Balance[]; movements: Movement[]; canRead: boolean; canManage: boolean; canManageWarehouses: boolean;
}) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [showForm, setShowForm] = useState(false);
  const [showWarehouseForm, setShowWarehouseForm] = useState(false);
  const [kind, setKind] = useState<"in" | "out" | "transfer">("in");
  const [branchId, setBranchId] = useState(props.branches[0]?.id ?? "");
  const [warehouseId, setWarehouseId] = useState("");
  const [fromBranchId, setFromBranchId] = useState(props.branches[0]?.id ?? "");
  const [fromWarehouseId, setFromWarehouseId] = useState("");
  const [toBranchId, setToBranchId] = useState(props.branches[0]?.id ?? "");
  const [toWarehouseId, setToWarehouseId] = useState("");
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<StockMovementResult>({});
  const warehouseOptions = (id: string) => props.warehouses.filter(w => w.branch_id === id && w.status === "active");
  const visibleBalances = useMemo(() => props.balances.filter(b => {
    const product = props.products.find(p => p.id === b.product_id);
    const warehouse = props.warehouses.find(w => w.id === b.warehouse_id);
    const q = query.trim().toLocaleLowerCase();
    return !q || [product?.name, product?.sku, warehouse?.name].some(v => v?.toLocaleLowerCase().includes(q));
  }), [props.balances, props.products, props.warehouses, query]);
  const productMap = new Map(props.products.map(p => [p.id, p]));
  const warehouseMap = new Map(props.warehouses.map(w => [w.id, w]));
  const fmt = (n: number) => new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 3 }).format(n);
  const date = (v: string) => new Intl.DateTimeFormat("fa-IR", { dateStyle: "short", timeStyle: "short" }).format(new Date(v));

  function submitWarehouse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = { businessId: props.businessId, branchId: String(data.get("branchId") ?? ""), name: String(data.get("name") ?? ""), code: String(data.get("code") ?? "") };
    startTransition(async () => { const response = await createWarehouseAction(input); setResult(response); if (response.notice) { setShowWarehouseForm(false); router.refresh(); } });
  }

  function toggleWarehouse(warehouse: Warehouse, active: boolean) {
    startTransition(async () => { const response = await setWarehouseActiveAction({ businessId: props.businessId, warehouseId: warehouse.id, active }); setResult(response); if (response.notice) router.refresh(); });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const input = {
      businessId: props.businessId,
      productId: String(data.get("productId") ?? ""),
      movementType: kind,
      quantity: Number(data.get("quantity")),
      fromBranchId: kind === "in" ? undefined : fromBranchId,
      fromWarehouseId: kind === "in" ? undefined : fromWarehouseId,
      toBranchId: kind === "out" ? undefined : (kind === "in" ? branchId : toBranchId),
      toWarehouseId: kind === "out" ? undefined : (kind === "in" ? warehouseId : toWarehouseId),
      note: String(data.get("note") ?? ""),
    };
    startTransition(async () => {
      const response = await createStockMovementAction(input);
      setResult(response);
      if (response.notice) { setShowForm(false); router.refresh(); }
    });
  }

  return <div className="customer-workspace">
    {result.error ? <p className="form-message error" role="alert">{result.error}</p> : null}
    {result.notice ? <p className="form-message notice" role="status">{result.notice}</p> : null}
    <section className="customer-toolbar">
      <div><strong>{visibleBalances.length.toLocaleString("fa-IR")} ردیف موجودی</strong><span> · مانده به تفکیک انبار و کالا</span></div>
      {props.canManage ? <button className="form-submit compact-submit" type="button" onClick={() => setShowForm(v => !v)}>{showForm ? "بستن فرم" : "+ ثبت گردش موجودی"}</button> : null}
    </section>
    {props.canManageWarehouses ? <section className="team-card customer-list-card">
      <div className="customer-list-heading"><div><h2>مدیریت انبارها</h2><p>هر انبار به یک شعبه متصل است؛ برای هر شعبه یک انبار اصلی پیش‌فرض وجود دارد</p></div>
        <button className="form-submit compact-submit" type="button" onClick={() => setShowWarehouseForm(v => !v)}>{showWarehouseForm ? "بستن" : "+ انبار جدید"}</button></div>
      {showWarehouseForm ? <form className="customer-form" onSubmit={submitWarehouse}><div className="customer-fields">
        <label className="field"><span>شعبه</span><select name="branchId" required>{props.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
        <label className="field"><span>نام انبار</span><input name="name" minLength={2} maxLength={120} required /></label>
        <label className="field"><span>کد انبار (لاتین)</span><input name="code" dir="ltr" pattern="[A-Za-z0-9_-]{2,24}" maxLength={24} required /></label>
      </div><button className="form-submit" type="submit" disabled={busy || props.branches.length === 0}>{busy ? "در حال ثبت..." : "ایجاد انبار"}</button></form> : null}
      <div className="product-list">{props.warehouses.map(w => <article className="product-row" key={w.id}>
        <div className="product-main"><strong>{w.name}{w.is_default ? " · انبار پیش‌فرض" : ""}</strong><span>{props.branches.find(b => b.id === w.branch_id)?.name ?? "شعبه"} · {w.code}</span></div>
        <div className="team-actions"><span className="customer-status">{w.status === "active" ? "فعال" : "غیرفعال"}</span>
          {!w.is_default ? <button className="signout-button" type="button" disabled={busy} onClick={() => toggleWarehouse(w, w.status !== "active")}>{w.status === "active" ? "غیرفعال‌سازی" : "فعال‌سازی"}</button> : null}</div>
      </article>)}</div>
    </section> : null}
    {showForm && props.canManage ? <section className="team-card customer-form-card">
      <h2>ثبت ورود، خروج یا انتقال</h2>
      <form className="customer-form" onSubmit={submit}>
        <div className="customer-fields">
          <label className="field"><span>نوع عملیات</span><select value={kind} onChange={e => setKind(e.target.value as typeof kind)}><option value="in">ورود به انبار</option><option value="out">خروج از انبار</option><option value="transfer">انتقال بین انبارها</option></select></label>
          <label className="field"><span>کالا</span><select name="productId" required defaultValue=""><option value="" disabled>انتخاب کالا</option>{props.products.filter(p => p).map(p => <option key={p.id} value={p.id}>{p.name}{p.sku ? ` · ${p.sku}` : ""}</option>)}</select></label>
          <label className="field"><span>مقدار</span><input name="quantity" type="number" min="0.001" step="0.001" required /></label>
          {kind !== "in" ? <>
            <label className="field"><span>شعبه مبدأ</span><select value={fromBranchId} onChange={e => {setFromBranchId(e.target.value);setFromWarehouseId("");}}>{props.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label className="field"><span>انبار مبدأ</span><select value={fromWarehouseId} onChange={e => setFromWarehouseId(e.target.value)} required><option value="">انتخاب انبار</option>{warehouseOptions(fromBranchId).map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          </> : null}
          {kind !== "out" ? <>
            <label className="field"><span>شعبه مقصد</span><select value={kind === "in" ? branchId : toBranchId} onChange={e => kind === "in" ? (setBranchId(e.target.value),setWarehouseId("")) : (setToBranchId(e.target.value),setToWarehouseId(""))}>{props.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
            <label className="field"><span>انبار مقصد</span><select value={kind === "in" ? warehouseId : toWarehouseId} onChange={e => kind === "in" ? setWarehouseId(e.target.value) : setToWarehouseId(e.target.value)} required><option value="">انتخاب انبار</option>{warehouseOptions(kind === "in" ? branchId : toBranchId).map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          </> : null}
          <label className="field customer-field-wide"><span>یادداشت</span><textarea name="note" rows={2} maxLength={1000} placeholder="علت یا توضیح گردش موجودی (اختیاری)" /></label>
        </div>
        <button className="form-submit" type="submit" disabled={busy || props.products.length === 0 || props.branches.length === 0}>{busy ? "در حال ثبت..." : "ثبت عملیات"}</button>
      </form>
    </section> : null}
    {props.canRead ? <section className="team-card customer-list-card">
      <div className="customer-list-heading"><div><h2>موجودی انبارها</h2><p>موجودی کالاها در هر انبار</p></div><input value={query} onChange={e => setQuery(e.target.value)} placeholder="جست‌وجوی کالا یا انبار..." aria-label="جست‌وجوی موجودی" /></div>
      <div className="product-list">{visibleBalances.map((b, i) => <article className="product-row" key={`${b.warehouse_id}-${b.product_id}-${i}`}>
        <div className="product-main"><strong>{productMap.get(b.product_id)?.name ?? "کالای نامشخص"}</strong><span>{warehouseMap.get(b.warehouse_id)?.name ?? "انبار"} · {productMap.get(b.product_id)?.unit_name ?? "واحد"}</span></div>
        <div className="product-prices"><span>موجودی: {fmt(Number(b.quantity_on_hand))}</span><span>{productMap.get(b.product_id)?.sku ? `کد: ${productMap.get(b.product_id)?.sku}` : "بدون کد"}</span></div>
      </article>)}
      {visibleBalances.length === 0 ? <p className="team-muted customer-empty">هنوز موجودی ثبت نشده است.</p> : null}</div>
    </section> : <section className="team-card customer-no-read"><h2>مجوز مشاهده موجودی فعال نیست</h2><p>برای مشاهده موجودی، مجوز inventory.stock.read لازم است.</p></section>}
    <section className="team-card customer-list-card">
      <div className="customer-list-heading"><div><h2>آخرین گردش‌ها</h2><p>تاریخچه ورود، خروج و انتقال موجودی</p></div></div>
      <div className="product-list">{props.movements.map(m => <article className="product-row" key={m.id}>
        <div className="product-main"><strong>{productMap.get(m.product_id)?.name ?? "کالا"}</strong><span>{m.movement_type === "in" ? "ورود" : m.movement_type === "out" ? "خروج" : "انتقال"} · {date(m.created_at)}</span></div>
        <div className="product-prices"><span>مقدار: {fmt(Number(m.quantity))}</span><span>{m.from_warehouse_id ? warehouseMap.get(m.from_warehouse_id)?.name ?? "مبدأ" : "—"} ← {m.to_warehouse_id ? warehouseMap.get(m.to_warehouse_id)?.name ?? "مقصد" : "—"}</span></div>
        <span className="customer-status">{m.note || "ثبت سیستمی"}</span>
      </article>)}</div>
    </section>
  </div>;
}
