"use client";

type Sale = { id:string; sale_number:string; branch_id:string; warehouse_id:string; status:string; subtotal:number; discount_total:number; tax_total:number; grand_total:number; created_at:string };
type Item = { id:string; sale_id:string; product_name_snapshot:string; quantity:number; unit_price:number; discount_amount:number; tax_amount:number; line_total:number };
type CostSnapshot = { sale_item_id:string; unit_cost:number };
type PreviousSale = { id:string; grand_total:number; tax_total:number; status:string };
type PreviousItem = { id:string; sale_id:string; quantity:number; unit_price:number; discount_amount:number };
type Receipt = { id:string; sale_id:string; amount:number; received_at:string };
type Reversal = { receipt_id:string; amount:number; reversed_at:string };
type Balance = { sale_id:string; balance_due:number };
type Branch = { id:string; name:string };
type Warehouse = { id:string; name:string; branch_id:string };
type Movement = { movement_type:string; quantity:number; from_branch_id:string|null; from_warehouse_id:string|null; to_branch_id:string|null; to_warehouse_id:string|null; created_at:string };

export function ReportsPanel(props: {
  businessId:string; from:string; to:string; rangeValid:boolean;
  canSales:boolean; canFinance:boolean; canCosts:boolean; canInventory:boolean; canExport:boolean;
  sales:Sale[]; items:Item[]; costSnapshots:CostSnapshot[]; previousSales:PreviousSale[]; previousItems:PreviousItem[]; previousCosts:CostSnapshot[]; receipts:Receipt[]; reversals:Reversal[]; balances:Balance[];
  branches:Branch[]; warehouses:Warehouse[]; movements:Movement[];
}) {
  const fmt = (n:number) => new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 2 }).format(n);
  const money = (n:number) => fmt(n) + " ریال";
  const confirmed = props.sales.filter(s => s.status === "confirmed");
  const drafts = props.sales.filter(s => s.status === "draft");
  const cancelled = props.sales.filter(s => s.status === "cancelled");
  const grossSales = confirmed.reduce((sum,s) => sum + Number(s.grand_total),0);
  const discounts = confirmed.reduce((sum,s) => sum + Number(s.discount_total),0);
  const costByItem = new Map(props.costSnapshots.map(snapshot => [snapshot.sale_item_id, Number(snapshot.unit_cost)]));
  const costedItems = props.items.filter(item => costByItem.has(item.id));
  const missingCostItems = props.items.length - costedItems.length;
  const totalCost = costedItems.reduce((sum,item) => sum + Number(item.quantity) * (costByItem.get(item.id) ?? 0), 0);
  const grossProfit = costedItems.reduce((sum,item) =>
    sum + Number(item.quantity) * Number(item.unit_price) - Number(item.discount_amount) -
      Number(item.quantity) * (costByItem.get(item.id) ?? 0), 0);
  const costCoverageComplete = props.items.length > 0 && missingCostItems === 0;
  const previousConfirmed = props.previousSales.filter(s => s.status === "confirmed");
  const previousRevenue = previousConfirmed.reduce((sum,s) => sum + Number(s.grand_total) - Number(s.tax_total),0);
  const previousCostByItem = new Map(props.previousCosts.map(snapshot => [snapshot.sale_item_id,Number(snapshot.unit_cost)]));
  const previousMissingCosts = props.previousItems.filter(item => !previousCostByItem.has(item.id)).length;
  const previousProfit = previousMissingCosts === 0 && props.previousItems.length > 0
    ? props.previousItems.reduce((sum,item) => sum + Number(item.quantity) * Number(item.unit_price) -
        Number(item.discount_amount) - Number(item.quantity) * (previousCostByItem.get(item.id) ?? 0),0)
    : null;
  const currentRevenue = grossSales - confirmed.reduce((sum,s) => sum + Number(s.tax_total),0);
  const profitChange = previousProfit !== null && previousProfit !== 0 && costCoverageComplete
    ? ((grossProfit - previousProfit) / Math.abs(previousProfit)) * 100 : null;
  const grossMarginPercent = costCoverageComplete && grossSales > 0
    ? (grossProfit / (grossSales - confirmed.reduce((sum,s) => sum + Number(s.tax_total),0))) * 100
    : null;
  const saleById = new Map(confirmed.map(sale => [sale.id,sale]));
  const branchProfit = new Map<string,{cost:number;profit:number;revenue:number;count:number}>();
  const warehouseProfit = new Map<string,{cost:number;profit:number;revenue:number;count:number}>();
  const monthlyProfit = new Map<string,{cost:number;profit:number;revenue:number}>();
  for (const item of costedItems) {
    const sale = saleById.get(item.sale_id);
    if (!sale) continue;
    const cost = Number(item.quantity) * (costByItem.get(item.id) ?? 0);
    const revenue = Number(item.quantity) * Number(item.unit_price) - Number(item.discount_amount);
    const profit = revenue - cost;
    const month = sale.created_at.slice(0,7);
    const monthRow = monthlyProfit.get(month) ?? {cost:0,profit:0,revenue:0};
    monthRow.cost += cost; monthRow.profit += profit; monthRow.revenue += revenue;
    monthlyProfit.set(month,monthRow);
    const branchRow = branchProfit.get(sale.branch_id) ?? {cost:0,profit:0,revenue:0,count:0};
    branchRow.cost += cost; branchRow.profit += profit; branchRow.revenue += revenue; branchRow.count++;
    branchProfit.set(sale.branch_id,branchRow);
    const warehouseRow = warehouseProfit.get(sale.warehouse_id) ?? {cost:0,profit:0,revenue:0,count:0};
    warehouseRow.cost += cost; warehouseRow.profit += profit; warehouseRow.revenue += revenue; warehouseRow.count++;
    warehouseProfit.set(sale.warehouse_id,warehouseRow);
  }
  const productProfit = new Map<string,{cost:number;profit:number;revenue:number}>();
  for (const item of costedItems) {
    const cost = Number(item.quantity) * (costByItem.get(item.id) ?? 0);
    const revenue = Number(item.quantity) * Number(item.unit_price) - Number(item.discount_amount);
    const row = productProfit.get(item.product_name_snapshot) ?? {cost:0,profit:0,revenue:0};
    row.cost += cost; row.profit += revenue - cost; row.revenue += revenue;
    productProfit.set(item.product_name_snapshot,row);
  }
  const netReceived = props.receipts.reduce((sum,r) => sum + Number(r.amount),0) -
    props.reversals.reduce((sum,r) => sum + Number(r.amount),0);
  const reversedIds = new Set(props.reversals.map(r => r.receipt_id));
  const reversedReceiptCount = reversedIds.size;
  const outstandingBalance = props.balances.reduce((sum,b) => sum + Number(b.balance_due),0);
  const branchName = new Map(props.branches.map(b => [b.id,b.name]));
  const warehouseName = new Map(props.warehouses.map(w => [w.id,w.name]));
  const daily = new Map<string,{count:number;total:number}>();
  for (const sale of confirmed) {
    const day = sale.created_at.slice(0,10);
    const row = daily.get(day) ?? {count:0,total:0};
    row.count += 1; row.total += Number(sale.grand_total); daily.set(day,row);
  }
  const products = new Map<string,{quantity:number;total:number}>();
  for (const item of props.items) {
    const row = products.get(item.product_name_snapshot) ?? {quantity:0,total:0};
    row.quantity += Number(item.quantity); row.total += Number(item.line_total);
    products.set(item.product_name_snapshot,row);
  }
  const topProducts = [...products.entries()].map(([name,value])=>({name,...value})).sort((a,b)=>b.total-a.total).slice(0,10);
  const branchSales = new Map<string,{count:number;total:number}>();
  for (const sale of confirmed) {
    const row = branchSales.get(sale.branch_id) ?? {count:0,total:0};
    row.count++; row.total += Number(sale.grand_total); branchSales.set(sale.branch_id,row);
  }
  const warehouseSales = new Map<string,{count:number;total:number}>();
  for (const sale of confirmed) {
    const row = warehouseSales.get(sale.warehouse_id) ?? {count:0,total:0};
    row.count++; row.total += Number(sale.grand_total); warehouseSales.set(sale.warehouse_id,row);
  }
  const movementSummary = {
    in: props.movements.filter(m=>m.movement_type==="in").reduce((n,m)=>n+Number(m.quantity),0),
    out: props.movements.filter(m=>m.movement_type==="out").reduce((n,m)=>n+Number(m.quantity),0),
    transfer: props.movements.filter(m=>m.movement_type==="transfer").reduce((n,m)=>n+Number(m.quantity),0),
  };
  function csvCell(value:unknown) {
    let text = String(value ?? "");
    if (text.length > 0 && "=+-@\t\r".includes(text[0])) text = "'" + text;
    return '"' + text.replaceAll('"','""') + '"';
  }
  function exportCsv() {
    const rows:string[][] = [["بخش","عنوان","مقدار","واحد"]];
    if (props.canSales) {
      rows.push(["فروش","تعداد فاکتور تاییدشده",String(confirmed.length),"فاکتور"]);
      rows.push(["فروش","مبلغ فروش تاییدشده",String(grossSales),"ریال"]);
      rows.push(["فروش","تخفیف",String(discounts),"ریال"]);
      for (const [day,value] of [...daily.entries()].sort((a,b)=>a[0].localeCompare(b[0]))) rows.push(["فروش روزانه",day,String(value.total),"ریال"]);
      for (const item of topProducts) rows.push(["کالای پرفروش",item.name,String(item.quantity),"تعداد"]);
      for (const [id,value] of branchSales) rows.push(["عملکرد شعبه",branchName.get(id) ?? "شعبه",String(value.total),"ریال"]);
      for (const [id,value] of warehouseSales) rows.push(["عملکرد انبار",warehouseName.get(id) ?? "انبار",String(value.total),"ریال"]);
    }
    if (props.canFinance) { rows.push(["مالی","دریافتی خالص بازه",String(netReceived),"ریال"]); rows.push(["مالی","مانده مطالبات",String(outstandingBalance),"ریال"]); }
    if (props.canCosts && costCoverageComplete) {
      rows.push(["سود و زیان","بهای تمام‌شده فروش",String(totalCost),"ریال"]);
      rows.push(["سود و زیان","سود ناخالص",String(grossProfit),"ریال"]);
      rows.push(["سود و زیان","حاشیه سود ناخالص",String(grossMarginPercent ?? 0),"درصد"]);
      for (const [name,value] of productProfit) rows.push(["سود کالا",name,String(value.profit),"ریال"]);
      for (const [id,value] of branchProfit) rows.push(["سود شعبه",branchName.get(id) ?? "شعبه",String(value.profit),"ریال"]);
      for (const [id,value] of warehouseProfit) rows.push(["سود انبار",warehouseName.get(id) ?? "انبار",String(value.profit),"ریال"]);
      for (const [month,value] of monthlyProfit) rows.push(["سود ماهانه",month,String(value.profit),"ریال"]);
    }
    if (props.canInventory) {
      rows.push(["انبار","ورودی",String(movementSummary.in),"واحد کالا"]);
      rows.push(["انبار","خروجی",String(movementSummary.out),"واحد کالا"]);
      rows.push(["انبار","انتقال",String(movementSummary.transfer),"واحد کالا"]);
    }
    const content = "\uFEFF" + rows.map(row=>row.map(csvCell).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob([content],{type:"text/csv;charset=utf-8"}));
    const a = document.createElement("a"); a.href=url; a.download=`kasbeman-reports-${props.from}-${props.to}.csv`; a.click();
    URL.revokeObjectURL(url);
  }
  return <div className="reports-workspace">
    <form className="reports-filter" method="get">
      <label className="field"><span>از تاریخ</span><input type="date" name="from" defaultValue={props.from} /></label>
      <label className="field"><span>تا تاریخ</span><input type="date" name="to" defaultValue={props.to} /></label>
      <button className="form-submit compact-submit" type="submit">اعمال بازه</button>
      {props.canExport ? <button className="signout-button" type="button" onClick={exportCsv}>خروجی CSV</button> : null}
    </form>
    {!props.rangeValid ? <p className="form-message error">تاریخ شروع باید قبل از تاریخ پایان باشد.</p> : null}
    <p className="reports-period">بازه گزارش: {props.from} تا {props.to} · خروجی فعلی CSV با کدگذاری UTF-8 است، نه فایل Excel واقعی.</p>
    {props.canSales ? <>
      <section className="overview-stats reports-stats">
        <article className="overview-stat"><span>فروش تأییدشده</span><strong>{money(grossSales)}</strong><small>{fmt(confirmed.length)} فاکتور</small></article>
        <article className="overview-stat"><span>پیش‌نویس‌ها</span><strong>{fmt(drafts.length)}</strong><small>فاکتور تأییدنشده</small></article>
        <article className="overview-stat"><span>تخفیف فروش</span><strong>{money(discounts)}</strong><small>روی فاکتورهای تأییدشده</small></article>
        <article className="overview-stat"><span>لغوشده</span><strong>{fmt(cancelled.length)}</strong><small>فاکتور لغوشده</small></article>
      </section>
      <section className="team-card reports-card">
        <div className="customer-list-heading"><div><h2>فروش روزانه</h2><p>بر اساس تاریخ ثبت فاکتورهای تأییدشده</p></div></div>
        <div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>روز</th><th>تعداد</th><th>مبلغ فروش</th></tr></thead><tbody>
          {[...daily.entries()].sort((a,b)=>b[0].localeCompare(a[0])).map(([day,value])=><tr key={day}><td>{day}</td><td>{fmt(value.count)}</td><td>{money(value.total)}</td></tr>)}
          {!daily.size ? <tr><td colSpan={3}>در این بازه فروش تأییدشده‌ای ثبت نشده است.</td></tr> : null}
        </tbody></table></div>
      </section>
      <section className="reports-grid">
        <div className="team-card reports-card"><h2>کالاها و خدمات پرفروش</h2><div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>قلم</th><th>تعداد</th><th>مبلغ</th></tr></thead><tbody>
          {topProducts.map(p=><tr key={p.name}><td>{p.name}</td><td>{fmt(p.quantity)}</td><td>{money(p.total)}</td></tr>)}
          {!topProducts.length ? <tr><td colSpan={3}>داده‌ای موجود نیست.</td></tr> : null}
        </tbody></table></div></div>
        <div className="team-card reports-card"><h2>عملکرد شعب</h2><div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>شعبه</th><th>فاکتور</th><th>فروش</th></tr></thead><tbody>
          {[...branchSales.entries()].map(([id,v])=><tr key={id}><td>{branchName.get(id) ?? "شعبه"}</td><td>{fmt(v.count)}</td><td>{money(v.total)}</td></tr>)}
          {!branchSales.size ? <tr><td colSpan={3}>داده‌ای موجود نیست.</td></tr> : null}
        </tbody></table></div></div>
      </section>
      <section className="team-card reports-card"><h2>عملکرد انبار بر اساس فاکتور فروش</h2><div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>انبار</th><th>فاکتور</th><th>فروش</th></tr></thead><tbody>
        {[...warehouseSales.entries()].map(([id,v])=><tr key={id}><td>{warehouseName.get(id) ?? "انبار"}</td><td>{fmt(v.count)}</td><td>{money(v.total)}</td></tr>)}
        {!warehouseSales.size ? <tr><td colSpan={3}>داده‌ای موجود نیست.</td></tr> : null}
      </tbody></table></div></section>
    </> : <p className="form-message">مجوز مشاهده فاکتورها را ندارید؛ بخش فروش نمایش داده نمی‌شود.</p>}
    {props.canCosts ? <section className="team-card reports-card">
      <h2>سود و زیان ناخالص تاریخی</h2>
      {costCoverageComplete ? <>
        <div className="overview-stats reports-stats">
          <article className="overview-stat"><span>بهای تمام‌شده فروش</span><strong>{money(totalCost)}</strong><small>بر اساس snapshot زمان تأیید</small></article>
          <article className="overview-stat"><span>سود ناخالص</span><strong>{money(grossProfit)}</strong><small>فروش بدون مالیات منهای بهای تمام‌شده</small></article>
          <article className="overview-stat"><span>حاشیه سود ناخالص</span><strong>{fmt(grossMarginPercent ?? 0)}٪</strong><small>نسبت سود به فروش بدون مالیات</small></article>
        </div>
        <div className="overview-stats reports-stats">
          <article className="overview-stat"><span>درآمد بدون مالیات</span><strong>{money(currentRevenue)}</strong><small>بازه جاری</small></article>
          <article className="overview-stat"><span>درآمد بازه قبل</span><strong>{money(previousRevenue)}</strong><small>بازه هم‌طول قبلی</small></article>
          <article className="overview-stat"><span>تغییر سود نسبت به قبل</span><strong>{profitChange === null ? "—" : fmt(profitChange) + "٪"}</strong><small>{previousProfit === null ? "اطلاعات بهای تمام‌شده بازه قبل کامل نیست" : "مقایسه سود ناخالص"}</small></article>
        </div>
        <div className="reports-grid">
          <div className="team-card reports-card"><h3>سود ناخالص شعب</h3><div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>شعبه</th><th>بهای تمام‌شده</th><th>سود ناخالص</th></tr></thead><tbody>
            {[...branchProfit.entries()].sort((a,b)=>b[1].profit-a[1].profit).map(([id,value])=><tr key={id}><td>{branchName.get(id) ?? "شعبه"}</td><td>{money(value.cost)}</td><td>{money(value.profit)}</td></tr>)}
            {!branchProfit.size ? <tr><td colSpan={3}>داده دارای بهای تمام‌شده موجود نیست.</td></tr> : null}
          </tbody></table></div></div>
          <div className="team-card reports-card"><h3>سود ناخالص انبارها</h3><div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>انبار</th><th>بهای تمام‌شده</th><th>سود ناخالص</th></tr></thead><tbody>
            {[...warehouseProfit.entries()].sort((a,b)=>b[1].profit-a[1].profit).map(([id,value])=><tr key={id}><td>{warehouseName.get(id) ?? "انبار"}</td><td>{money(value.cost)}</td><td>{money(value.profit)}</td></tr>)}
            {!warehouseProfit.size ? <tr><td colSpan={3}>داده دارای بهای تمام‌شده موجود نیست.</td></tr> : null}
          </tbody></table></div></div>
        </div>
        <div className="team-card reports-card"><h3>روند سود ماهانه</h3><div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>ماه</th><th>درآمد بدون مالیات</th><th>بهای تمام‌شده</th><th>سود ناخالص</th></tr></thead><tbody>
          {[...monthlyProfit.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([month,value])=><tr key={month}><td>{month}</td><td>{money(value.revenue)}</td><td>{money(value.cost)}</td><td>{money(value.profit)}</td></tr>)}
          {!monthlyProfit.size ? <tr><td colSpan={4}>داده‌ای موجود نیست.</td></tr> : null}
        </tbody></table></div></div>
        <div className="reports-table-wrap"><table className="reports-table"><thead><tr><th>کالا / خدمت</th><th>بهای تمام‌شده</th><th>سود ناخالص</th></tr></thead><tbody>
          {[...productProfit.entries()].sort((a,b)=>b[1].profit-a[1].profit).map(([name,value])=><tr key={name}><td>{name}</td><td>{money(value.cost)}</td><td>{money(value.profit)}</td></tr>)}
        </tbody></table></div>
      </> : <p className="form-message">محاسبه کامل سود ممکن نیست: {fmt(missingCostItems)} قلم از فروش‌های این بازه فاقد بهای تمام‌شده تاریخی است. برای جلوگیری از گزارش گمراه‌کننده، جمع سود نمایش داده نمی‌شود.</p>}
    </section> : <p className="form-message">برای مشاهده بهای تمام‌شده و سود ناخالص، مجوز مستقل مالی لازم است.</p>}
    {props.canFinance ? <section className="overview-stats reports-stats">
      <article className="overview-stat"><span>دریافتی خالص</span><strong>{money(netReceived)}</strong><small>دریافت‌ها منهای برگشت‌ها در بازه</small></article>
      <article className="overview-stat"><span>دریافت‌های ثبت‌شده</span><strong>{fmt(props.receipts.length)}</strong><small>تعداد تراکنش‌ها</small></article>
      <article className="overview-stat"><span>برگشت دریافت</span><strong>{money(props.reversals.reduce((n,r)=>n+Number(r.amount),0))}</strong><small>{fmt(reversedReceiptCount)} رسید برگشت‌خورده</small></article>
      <article className="overview-stat"><span>مانده مطالبات</span><strong>{money(outstandingBalance)}</strong><small>فاکتورهای تأییدشده همین بازه</small></article>
    </section> : <p className="form-message">مجوز مشاهده اطلاعات مالی را ندارید؛ ارقام دریافت‌ها پنهان هستند.</p>}
    {props.canInventory ? <section className="overview-stats reports-stats">
      <article className="overview-stat"><span>ورودی انبار</span><strong>{fmt(movementSummary.in)}</strong><small>مجموع تعداد کالا</small></article>
      <article className="overview-stat"><span>خروجی انبار</span><strong>{fmt(movementSummary.out)}</strong><small>مجموع تعداد کالا</small></article>
      <article className="overview-stat"><span>انتقال بین انبارها</span><strong>{fmt(movementSummary.transfer)}</strong><small>مجموع تعداد کالا</small></article>
      <article className="overview-stat"><span>تعداد گردش‌ها</span><strong>{fmt(props.movements.length)}</strong><small>در بازه انتخابی</small></article>
    </section> : <p className="form-message">مجوز مشاهده موجودی را ندارید؛ گزارش گردش انبار پنهان است.</p>}
    <p className="reports-note">سود ناخالص فقط زمانی نمایش داده می‌شود که تمام اقلام فروش بازه دارای snapshot معتبر باشند. مالیات از درآمد مبنای حاشیه سود کنار گذاشته شده است؛ ارقام فروش و هزینه با واحد پول ثبت‌شده کسب‌وکار نمایش داده می‌شوند.</p>
  </div>;
}
