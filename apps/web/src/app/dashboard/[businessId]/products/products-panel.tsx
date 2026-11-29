"use client";

import { useMemo, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createProductAction, updateProductAction, setProductArchivedAction, type ProductActionResult } from "@/app/actions/products";

type Product = {
  id: string; name: string; sku: string | null; barcode: string | null;
  product_type: "goods" | "service"; unit_name: string; sale_price: number;
  purchase_price: number; status: "active" | "archived"; description?: string | null;
};

export function ProductsPanel(props: { businessId: string; products: Product[]; canRead: boolean; canCreate: boolean }) {
  const router = useRouter();
  const [busy, startTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [result, setResult] = useState<ProductActionResult>({});
  const visible = useMemo(() => props.products.filter(p => {
    if (!showArchived && p.status === "archived") return false;
    const q = query.trim().toLocaleLowerCase();
    return !q || [p.name, p.sku, p.barcode].some(v => v?.toLocaleLowerCase().includes(q));
  }), [props.products, query, showArchived]);
  const money = (value: number) => new Intl.NumberFormat("fa-IR").format(value) + " ریال";

  function submit(event: FormEvent<HTMLFormElement>, productId?: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const price = (key: string) => Number(String(data.get(key) ?? "0").replaceAll(",", ""));
    const input = {
      businessId: props.businessId, name: String(data.get("name") ?? ""),
      sku: String(data.get("sku") ?? ""), barcode: String(data.get("barcode") ?? ""),
      productType: String(data.get("productType") ?? "goods"),
      unitName: String(data.get("unitName") ?? "عدد"), salePrice: price("salePrice"),
      purchasePrice: price("purchasePrice"), description: String(data.get("description") ?? ""),
    };
    startTransition(async () => {
      const response = productId
        ? await updateProductAction({ ...input, productId })
        : await createProductAction(input);
      setResult(response);
      if (response.notice) {
        form.reset(); setShowCreate(false); setEditing(null); router.refresh();
      }
    });
  }

  function archive(product: Product, archived: boolean) {
    startTransition(async () => {
      const response = await setProductArchivedAction({ businessId: props.businessId, productId: product.id, archived });
      setResult(response);
      if (response.notice) router.refresh();
    });
  }

  const productForm = (product?: Product) => (
    <form className="customer-form" onSubmit={e => submit(e, product?.id)}>
      <div className="customer-fields">
        <label className="field"><span>نام کالا یا خدمت *</span><input name="name" required minLength={2} maxLength={180} defaultValue={product?.name ?? ""} /></label>
        <label className="field"><span>نوع</span><select name="productType" defaultValue={product?.product_type ?? "goods"}><option value="goods">کالا</option><option value="service">خدمت</option></select></label>
        <label className="field"><span>کد کالا</span><input name="sku" maxLength={80} dir="ltr" defaultValue={product?.sku ?? ""} /></label>
        <label className="field"><span>بارکد</span><input name="barcode" maxLength={80} dir="ltr" defaultValue={product?.barcode ?? ""} /></label>
        <label className="field"><span>واحد اندازه‌گیری</span><input name="unitName" defaultValue={product?.unit_name ?? "عدد"} required maxLength={24} /></label>
        <label className="field"><span>قیمت فروش (ریال) *</span><input name="salePrice" type="number" min="0" step="1" defaultValue={product?.sale_price ?? 0} required /></label>
        <label className="field"><span>قیمت خرید (ریال)</span><input name="purchasePrice" type="number" min="0" step="1" defaultValue={product?.purchase_price ?? 0} /></label>
        <label className="field customer-field-wide"><span>توضیحات</span><textarea name="description" rows={3} maxLength={2000} defaultValue={product?.description ?? ""} /></label>
      </div>
      <div className="team-actions">
        <button className="form-submit" type="submit" disabled={busy}>{busy ? "در حال ذخیره..." : product ? "ذخیره تغییرات" : "ثبت کالا یا خدمت"}</button>
        {product ? <button className="signout-button" type="button" onClick={() => setEditing(null)}>انصراف</button> : null}
      </div>
    </form>
  );

  return <div className="customer-workspace">
    {result.error ? <p className="form-message error" role="alert">{result.error}</p> : null}
    {result.notice ? <p className="form-message notice" role="status">{result.notice}</p> : null}
    <section className="customer-toolbar">
      <div><strong>{props.canRead ? `${visible.length.toLocaleString("fa-IR")} قلم در فهرست` : "مجوز ثبت کالا فعال است"}</strong><span> · کالاها و خدمات کسب‌وکار</span></div>
      {props.canCreate ? <button type="button" className="form-submit compact-submit" onClick={() => {setShowCreate(v => !v);setEditing(null);}}>{showCreate ? "بستن فرم" : "+ کالای جدید"}</button> : null}
    </section>
    {showCreate && props.canCreate ? <section className="team-card customer-form-card"><h2>ثبت کالا یا خدمت</h2>{productForm()}</section> : null}
    {props.canRead ? <section className="team-card customer-list-card">
      <div className="customer-list-heading">
        <div><h2>فهرست کالاها و خدمات</h2><p>جست‌وجو بر اساس نام، کد کالا یا بارکد</p></div>
        <input aria-label="جست‌وجوی کالا" placeholder="جست‌وجوی کالا..." value={query} onChange={e => setQuery(e.target.value)} />
      </div>
      <label className="field checkbox-field"><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} /> نمایش کالاهای بایگانی‌شده</label>
      <div className="product-list">
        {visible.map(p => <article className="product-row" key={p.id}>
          <div className="product-main"><strong>{p.name}</strong><span>{p.product_type === "goods" ? "کالا" : "خدمت"} · {p.unit_name}{p.sku ? ` · کد: ${p.sku}` : ""}{p.barcode ? ` · بارکد: ${p.barcode}` : ""}</span></div>
          <div className="product-prices"><span>فروش: {money(Number(p.sale_price))}</span><span>خرید: {money(Number(p.purchase_price))}</span></div>
          <span className={p.status === "active" ? "customer-status" : "customer-status archived"}>{p.status === "active" ? "فعال" : "بایگانی"}</span>
          {props.canCreate ? <div className="team-actions">
            <button type="button" className="signout-button" onClick={() => {setEditing(editing?.id === p.id ? null : p);setShowCreate(false);}}>ویرایش</button>
            <button type="button" className="signout-button" disabled={busy} onClick={() => archive(p, p.status === "active")}>{p.status === "active" ? "بایگانی" : "فعال‌سازی مجدد"}</button>
          </div> : null}
          {editing?.id === p.id ? <div className="customer-field-wide team-card customer-form-card"><h3>ویرایش {p.name}</h3>{productForm(p)}</div> : null}
        </article>)}
        {visible.length === 0 ? <p className="team-muted customer-empty">موردی پیدا نشد؛ می‌توانی اولین کالا یا خدمت را ثبت کنی.</p> : null}
      </div>
    </section> : <section className="team-card customer-no-read"><h2>مجوز مشاهده کالاها فعال نیست</h2><p>برای مشاهده فهرست، از مدیر کسب‌وکار بخواه مجوز inventory.items.read را به نقش تو اضافه کند.</p></section>}
  </div>;
}
