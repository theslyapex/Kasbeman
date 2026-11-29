"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  createPurchaseOrderAction, createSupplierAction, receivePurchaseOrderAction,
  submitPurchaseOrderAction, type PurchasingActionResult,
} from "@/app/actions/purchasing";

type Supplier = { id: string; name: string; phone: string | null; email: string | null; status: string };
type Branch = { id: string; name: string };
type Warehouse = { id: string; branch_id: string; name: string; status: string };
type Product = { id: string; name: string; sku: string | null; purchase_price: number; product_type: string };
type OrderItem = { id: string; product_id: string; product_name_snapshot: string; sku_snapshot: string | null; quantity: number; unit_cost: number; line_total: number; received_quantity: number };
type Receipt = { id: string; purchase_order_id: string; received_at: string; note: string | null };
type Order = { id: string; branch_id: string; warehouse_id: string; supplier_id: string; order_number: string; status: string; order_date: string; expected_at: string | null; subtotal: number; notes: string | null; created_at: string; received_at: string | null };

const money = (value: number) => new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }).format(value) + " ریال";
const qty = (value: number) => new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 3 }).format(value);
const statusLabel: Record<string, string> = {
  draft: "پیش‌نویس", ordered: "ارسال‌شده", partially_received: "دریافت مرحله‌ای", received: "تکمیل‌شده", cancelled: "لغوشده",
};

export function PurchasingPanel(props: {
  businessId: string; suppliers: Supplier[]; branches: Branch[]; warehouses: Warehouse[];
  products: Product[]; orders: Order[]; items: OrderItem[]; receipts: Receipt[];
  canReadSuppliers: boolean; canManageSuppliers: boolean; canReadOrders: boolean;
  canManageOrders: boolean; canReceive: boolean;
}) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [result, setResult] = useState<PurchasingActionResult>({});
  const [showSupplierForm, setShowSupplierForm] = useState(false);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [query, setQuery] = useState("");
  const [branchId, setBranchId] = useState(props.branches[0]?.id ?? "");
  const [warehouseId, setWarehouseId] = useState("");
  const [lines, setLines] = useState([{ productId: "", quantity: "1", unitCost: "0" }]);

  const itemsByOrder = useMemo(() => {
    const grouped = new Map<string, OrderItem[]>();
    for (const item of props.items) grouped.set(item.id ? (props.orders.find(o => o.id === itemOrderId(item.id, props.items, props.orders))?.id ?? "") : "", grouped.get("") ?? []);
    const byId = new Map<string, OrderItem[]>();
    for (const order of props.orders) byId.set(order.id, props.items.filter(item => itemOrderId(item.id, props.items, props.orders) === order.id));
    return byId;
  }, [props.items, props.orders]);
  const receiptsByOrder = useMemo(() => {
    const grouped = new Map<string, Receipt[]>();
    for (const receipt of props.receipts) grouped.set(receipt.purchase_order_id, [...(grouped.get(receipt.purchase_order_id) ?? []), receipt]);
    return grouped;
  }, [props.receipts]);
  const supplierMap = useMemo(() => new Map(props.suppliers.map(s => [s.id, s])), [props.suppliers]);
  const branchMap = useMemo(() => new Map(props.branches.map(b => [b.id, b.name])), [props.branches]);
  const warehouseMap = useMemo(() => new Map(props.warehouses.map(w => [w.id, w.name])), [props.warehouses]);
  const visibleOrders = useMemo(() => props.orders.filter(order => {
    const q = query.trim().toLocaleLowerCase();
    return !q || [order.order_number, supplierMap.get(order.supplier_id)?.name, statusLabel[order.status]]
      .some(value => value?.toLocaleLowerCase().includes(q));
  }), [props.orders, query, supplierMap]);

  function run(action: () => Promise<PurchasingActionResult>, after?: () => void) {
    startTransition(async () => {
      const response = await action();
      setResult(response);
      if (response.notice) { after?.(); router.refresh(); }
    });
  }

  function submitSupplier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const form = event.currentTarget;
    const input = {
      businessId: props.businessId, name: String(data.get("name") ?? ""),
      legalName: String(data.get("legalName") ?? ""), nationalId: String(data.get("nationalId") ?? ""),
      phone: String(data.get("phone") ?? ""), email: String(data.get("email") ?? ""),
      address: String(data.get("address") ?? ""), notes: String(data.get("notes") ?? ""),
    };
    run(() => createSupplierAction(input), () => { form.reset(); setShowSupplierForm(false); });
  }

  function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const form = event.currentTarget;
    const orderItems = lines.filter(line => line.productId && Number(line.quantity) > 0)
      .map(line => ({ productId: line.productId, quantity: Number(line.quantity), unitCost: Number(line.unitCost) }));
    const input = {
      businessId: props.businessId, branchId, warehouseId,
      supplierId: String(data.get("supplierId") ?? ""),
      orderNumber: String(data.get("orderNumber") ?? ""),
      orderDate: String(data.get("orderDate") ?? ""),
      expectedAt: String(data.get("expectedAt") ?? "") || undefined,
      notes: String(data.get("notes") ?? ""), items: orderItems,
    };
    run(() => createPurchaseOrderAction(input), () => {
      form.reset(); setLines([{ productId: "", quantity: "1", unitCost: "0" }]);
      setShowOrderForm(false);
    });
  }

  function submitOrderForReceiving(event: FormEvent<HTMLFormElement>, order: Order) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const orderItems = itemsByOrder.get(order.id) ?? [];
    const received = orderItems.map(item => ({
      orderItemId: item.id, quantity: Number(data.get(`quantity_${item.id}`) ?? 0),
    })).filter(item => Number.isFinite(item.quantity) && item.quantity > 0);
    if (!received.length) { setResult({ error: "حداقل مقدار یک قلم را برای دریافت وارد کنید." }); return; }
    run(() => receivePurchaseOrderAction({
      businessId: props.businessId, orderId: order.id, idempotencyKey: crypto.randomUUID(),
      note: String(data.get("note") ?? ""), items: received,
    }));
  }

  return <div className="customer-workspace">
    {result.error ? <p className="form-message error" role="alert">{result.error}</p> : null}
    {result.notice ? <p className="form-message notice" role="status">{result.notice}</p> : null}

    <section className="customer-toolbar">
      <div><strong>{props.canReadOrders ? `${visibleOrders.length.toLocaleString("fa-IR")} سفارش خرید` : "ماژول خرید"}</strong><span> · سفارش‌ها و دریافت کالا</span></div>
      <div className="customer-toolbar-actions">
        {props.canManageSuppliers ? <button className="secondary-action" type="button" onClick={() => setShowSupplierForm(v => !v)}>{showSupplierForm ? "بستن" : "+ تأمین‌کننده"}</button> : null}
        {props.canManageOrders ? <button className="form-submit compact-submit" type="button" onClick={() => setShowOrderForm(v => !v)}>{showOrderForm ? "بستن" : "+ سفارش خرید"}</button> : null}
      </div>
    </section>

    {showSupplierForm && props.canManageSuppliers ? <section className="team-card customer-form-card">
      <h2>ثبت تأمین‌کننده</h2>
      <form className="customer-form" onSubmit={submitSupplier}>
        <div className="customer-fields">
          <label className="field"><span>نام تأمین‌کننده *</span><input name="name" required minLength={2} maxLength={180}/></label>
          <label className="field"><span>نام حقوقی</span><input name="legalName" maxLength={180}/></label>
          <label className="field"><span>شناسه ملی</span><input name="nationalId" dir="ltr" maxLength={40}/></label>
          <label className="field"><span>تلفن</span><input name="phone" dir="ltr" maxLength={32}/></label>
          <label className="field"><span>ایمیل</span><input name="email" type="email" dir="ltr" maxLength={254}/></label>
          <label className="field"><span>نشانی</span><input name="address" maxLength={500}/></label>
          <label className="field customer-field-wide"><span>یادداشت</span><textarea name="notes" rows={2} maxLength={2000}/></label>
        </div>
        <button className="form-submit" type="submit" disabled={busy}>ثبت تأمین‌کننده</button>
      </form>
    </section> : null}

    {showOrderForm && props.canManageOrders ? <section className="team-card customer-form-card">
      <h2>ایجاد سفارش خرید</h2>
      <form className="customer-form" onSubmit={submitOrder}>
        <div className="customer-fields">
          <label className="field"><span>تأمین‌کننده *</span><select name="supplierId" required defaultValue=""><option value="" disabled>انتخاب تأمین‌کننده</option>{props.suppliers.filter(s => s.status === "active").map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label className="field"><span>شماره سفارش *</span><input name="orderNumber" required maxLength={48}/></label>
          <label className="field"><span>شعبه *</span><select value={branchId} onChange={e => {setBranchId(e.target.value);setWarehouseId("");}} required>{props.branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>
          <label className="field"><span>انبار مقصد *</span><select value={warehouseId} onChange={e => setWarehouseId(e.target.value)} required><option value="">انتخاب انبار</option>{props.warehouses.filter(w => w.branch_id === branchId && w.status === "active").map(w => <option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
          <label className="field"><span>تاریخ سفارش *</span><input name="orderDate" type="date" defaultValue={new Date().toISOString().slice(0,10)} required/></label>
          <label className="field"><span>تاریخ مورد انتظار</span><input name="expectedAt" type="date"/></label>
          <label className="field customer-field-wide"><span>یادداشت</span><textarea name="notes" rows={2} maxLength={2000}/></label>
        </div>
        <div className="team-card customer-list-card">
          <div className="customer-list-heading"><div><h3>اقلام سفارش</h3><p>قیمت خرید در زمان ثبت سفارش ذخیره می‌شود</p></div><button type="button" className="secondary-action" onClick={() => setLines(v => [...v, {productId:"",quantity:"1",unitCost:"0"}])}>+ افزودن قلم</button></div>
          {lines.map((line, index) => <div className="customer-fields" key={index}>
            <label className="field"><span>کالا</span><select value={line.productId} onChange={e => setLines(v => v.map((x,i) => i === index ? {...x,productId:e.target.value,unitCost:String(props.products.find(p=>p.id===e.target.value)?.purchase_price ?? 0)} : x))} required><option value="">انتخاب کالا</option>{props.products.filter(p=>p.product_type==="goods").map(p=><option key={p.id} value={p.id}>{p.name}{p.sku ? ` · ${p.sku}` : ""}</option>)}</select></label>
            <label className="field"><span>تعداد</span><input type="number" min="0.001" step="0.001" value={line.quantity} onChange={e=>setLines(v=>v.map((x,i)=>i===index?{...x,quantity:e.target.value}:x))} required/></label>
            <label className="field"><span>قیمت واحد (ریال)</span><input type="number" min="0" step="1" value={line.unitCost} onChange={e=>setLines(v=>v.map((x,i)=>i===index?{...x,unitCost:e.target.value}:x))} required/></label>
            {lines.length > 1 ? <button type="button" className="signout-button" onClick={()=>setLines(v=>v.filter((_,i)=>i!==index))}>حذف قلم</button> : null}
          </div>)}
        </div>
        <button className="form-submit" type="submit" disabled={busy || !props.suppliers.some(s=>s.status==="active") || !warehouseId}>ایجاد پیش‌نویس سفارش</button>
      </form>
    </section> : null}

    {props.canReadSuppliers ? <section className="team-card customer-list-card">
      <div className="customer-list-heading"><div><h2>تأمین‌کنندگان</h2><p>پرونده‌های ثبت‌شده در این کسب‌وکار</p></div></div>
      <div className="product-list">
        {props.suppliers.map(s => <article className="product-row" key={s.id}>
          <div className="product-main"><strong>{s.name}</strong><span>{s.phone || "بدون تلفن"}{s.email ? ` · ${s.email}` : ""}</span></div>
          <span className={s.status === "active" ? "customer-status" : "customer-status archived"}>{s.status === "active" ? "فعال" : "بایگانی"}</span>
        </article>)}
        {!props.suppliers.length ? <p className="team-muted customer-empty">هنوز تأمین‌کننده‌ای ثبت نشده است.</p> : null}
      </div>
    </section> : null}

    {props.canReadOrders ? <section className="team-card customer-list-card">
      <div className="customer-list-heading"><div><h2>سفارش‌های خرید</h2><p>وضعیت سفارش، مانده قابل دریافت و تاریخچه دریافت</p></div><input aria-label="جست‌وجوی سفارش خرید" placeholder="شماره یا تأمین‌کننده..." value={query} onChange={e=>setQuery(e.target.value)}/></div>
      <div className="product-list">
        {visibleOrders.map(order => {
          const orderItems = itemsByOrder.get(order.id) ?? [];
          const received = orderItems.reduce((sum,item)=>sum+Number(item.received_quantity),0);
          const ordered = orderItems.reduce((sum,item)=>sum+Number(item.quantity),0);
          const receipts = receiptsByOrder.get(order.id) ?? [];
          return <article className="customer-card" key={order.id}>
            <div className="customer-card-heading"><div><h3>{order.order_number}</h3><small>{supplierMap.get(order.supplier_id)?.name ?? "تأمین‌کننده"} · {branchMap.get(order.branch_id) ?? "شعبه"} · {warehouseMap.get(order.warehouse_id) ?? "انبار"}</small></div><span className="customer-status">{statusLabel[order.status] ?? order.status}</span></div>
            <div className="customer-contact-grid">
              <div><small>مبلغ سفارش</small><strong>{money(Number(order.subtotal))}</strong></div>
              <div><small>دریافت‌شده</small><strong>{qty(received)} از {qty(ordered)}</strong></div>
              <div><small>تاریخ سفارش</small><strong>{new Date(order.order_date+"T00:00:00").toLocaleDateString("fa-IR")}</strong></div>
              <div><small>موعد مورد انتظار</small><strong>{order.expected_at ? new Date(order.expected_at+"T00:00:00").toLocaleDateString("fa-IR") : "تعیین نشده"}</strong></div>
            </div>
            <details className="customer-ledger">
              <summary>اقلام سفارش و دریافت‌ها ({orderItems.length} قلم · {receipts.length} رسید)</summary>
              <div className="product-list">{orderItems.map(item=><div className="product-row" key={item.id}>
                <div className="product-main"><strong>{item.product_name_snapshot}</strong><span>{money(Number(item.unit_cost))} برای هر واحد</span></div>
                <span>{qty(Number(item.received_quantity))} / {qty(Number(item.quantity))}</span>
              </div>)}</div>
              {receipts.map(receipt=><p className="customer-notes" key={receipt.id}>رسید {new Date(receipt.received_at).toLocaleString("fa-IR")}{receipt.note ? ` · ${receipt.note}` : ""}</p>)}
            </details>
            {order.status === "draft" && props.canManageOrders ? <button type="button" className="form-submit compact-submit" disabled={busy} onClick={()=>run(()=>submitPurchaseOrderAction({businessId:props.businessId,orderId:order.id}))}>ارسال سفارش برای تأمین‌کننده</button> : null}
            {["ordered","partially_received"].includes(order.status) && props.canReceive ? <details className="customer-ledger">
              <summary>ثبت دریافت کالا</summary>
              <form className="customer-form" onSubmit={e=>submitOrderForReceiving(e,order)}>
                {orderItems.filter(item=>Number(item.quantity)>Number(item.received_quantity)).map(item=><label className="field" key={item.id}><span>{item.product_name_snapshot} · مانده {qty(Number(item.quantity)-Number(item.received_quantity))}</span><input name={`quantity_${item.id}`} type="number" min="0" max={Number(item.quantity)-Number(item.received_quantity)} step="0.001" placeholder="مقدار دریافت‌شده"/></label>)}
                <label className="field"><span>یادداشت رسید</span><input name="note" maxLength={1000}/></label>
                <button className="form-submit" type="submit" disabled={busy}>ثبت دریافت و ورود به انبار</button>
              </form>
            </details> : null}
          </article>;
        })}
        {!visibleOrders.length ? <p className="team-muted customer-empty">سفارشی مطابق جست‌وجو پیدا نشد.</p> : null}
      </div>
    </section> : <section className="team-card customer-no-read"><h2>مجوز مشاهده سفارش‌های خرید فعال نیست</h2><p>برای مشاهده سفارش‌ها، از مدیر کسب‌وکار بخواه مجوز purchasing.orders.read را به نقش تو اضافه کند.</p></section>}
  </div>;
}

// The order-item relation is loaded separately; the server annotates it by order ID.
function itemOrderId(itemId: string, allItems: OrderItem[], orders: Order[]) {
  const candidate = allItems.find(item => item.id === itemId) as (OrderItem & { purchase_order_id?: string }) | undefined;
  return candidate?.purchase_order_id ?? orders.find(order => order.id === (candidate as unknown as { purchase_order_id?: string })?.purchase_order_id)?.id ?? "";
}
