"use client";


type WorkbookSheet = { name:string; rows:Array<Array<string|number>> };
const xmlEscape = (value:string) => value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&apos;");
function crc32(bytes:Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit=0; bit<8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function zipStore(files:Array<{name:string;data:string}>) {
  const encoder = new TextEncoder();
  const chunks:Uint8Array[] = [];
  const central:Uint8Array[] = [];
  let offset = 0;
  const put16=(view:DataView,pos:number,value:number)=>view.setUint16(pos,value,true);
  const put32=(view:DataView,pos:number,value:number)=>view.setUint32(pos,value,true);
  for (const file of files) {
    const name=encoder.encode(file.name), data=encoder.encode(file.data), crc=crc32(data);
    const local=new Uint8Array(30+name.length+data.length), lv=new DataView(local.buffer);
    put32(lv,0,0x04034b50); put16(lv,4,20); put16(lv,6,0x0800); put16(lv,8,0);
    put16(lv,10,0); put16(lv,12,0); put32(lv,14,crc); put32(lv,18,data.length); put32(lv,22,data.length);
    put16(lv,26,name.length); put16(lv,28,0); local.set(name,30); local.set(data,30+name.length);
    chunks.push(local);
    const dir=new Uint8Array(46+name.length), dv=new DataView(dir.buffer);
    put32(dv,0,0x02014b50); put16(dv,4,20); put16(dv,6,20); put16(dv,8,0x0800); put16(dv,10,0);
    put16(dv,12,0); put16(dv,14,0); put32(dv,16,crc); put32(dv,20,data.length); put32(dv,24,data.length);
    put16(dv,28,name.length); put16(dv,30,0); put16(dv,32,0); put16(dv,34,0); put16(dv,36,0);
    put32(dv,38,0); put32(dv,42,offset); dir.set(name,46); central.push(dir);
    offset += local.length;
  }
  const centralSize=central.reduce((sum,item)=>sum+item.length,0);
  const end=new Uint8Array(22), ev=new DataView(end.buffer);
  put32(ev,0,0x06054b50); put16(ev,4,0); put16(ev,6,0); put16(ev,8,files.length); put16(ev,10,files.length);
  put32(ev,12,centralSize); put32(ev,16,offset); put16(ev,20,0);
  const parts=[...chunks,...central,end];
  const output=new Uint8Array(parts.reduce((sum,part)=>sum+part.length,0));
  let cursor=0;
  for (const part of parts) { output.set(part,cursor); cursor+=part.length; }
  return new Blob([output.buffer as ArrayBuffer],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}
function buildXlsx(sheets:WorkbookSheet[]) {
  const files:Array<{name:string;data:string}>=[
    {name:"[Content_Types].xml",data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+sheets.map((_,i)=>'<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("")+'</Types>'},
    {name:"_rels/.rels",data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {name:"xl/workbook.xml",data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+sheets.map((s,i)=>'<sheet name="'+xmlEscape(s.name.slice(0,31))+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+'</sheets></workbook>'},
    {name:"xl/_rels/workbook.xml.rels",data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+sheets.map((_,i)=>'<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>').join("")+'<Relationship Id="rId'+(sheets.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'},
    {name:"xl/styles.xml",data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Tahoma"/></font><font><b/><sz val="11"/><name val="Tahoma"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs></styleSheet>'}
  ];
  const colName=(n:number)=>{let out=""; for(n++;n>0;n=Math.floor((n-1)/26)) out=String.fromCharCode(65+(n-1)%26)+out; return out;};
  sheets.forEach((sheet,index)=>{
    const rows=sheet.rows.map((row,r)=>'<row r="'+(r+1)+'">'+row.map((value,col)=>{
      const ref=colName(col)+(r+1);
      if(typeof value==="number" && Number.isFinite(value)) return '<c r="'+ref+'" s="'+(r===0?1:2)+'"><v>'+value+'</v></c>';
      return '<c r="'+ref+'" t="inlineStr" s="'+(r===0?1:0)+'"><is><t xml:space="preserve">'+xmlEscape(String(value??""))+'</t></is></c>';
    }).join("")+'</row>').join("");
    files.push({name:"xl/worksheets/sheet"+(index+1)+".xml",data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><sheetFormatPr defaultRowHeight="18"/><sheetData>'+rows+'</sheetData></worksheet>'});
  });
  return zipStore(files);
}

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
  function workbookSheets():WorkbookSheet[] {
    const sheets:WorkbookSheet[] = [];
    if (props.canSales) {
      sheets.push({name:"خلاصه فروش",rows:[["شاخص","مقدار","واحد"],["تعداد فاکتور تأییدشده",confirmed.length,"فاکتور"],["فروش تأییدشده",grossSales,"ریال"],["تخفیف",discounts,"ریال"]]});
      sheets.push({name:"فروش روزانه",rows:[["تاریخ","تعداد فاکتور","مبلغ فروش"],...[...daily.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([day,v])=>[day,v.count,v.total])]});
      sheets.push({name:"کالاهای پرفروش",rows:[["کالا / خدمت","تعداد","مبلغ"],...topProducts.map(v=>[v.name,v.quantity,v.total])]});
      sheets.push({name:"عملکرد شعب",rows:[["شعبه","تعداد فاکتور","فروش"],...[...branchSales.entries()].map(([id,v])=>[branchName.get(id)??"شعبه",v.count,v.total])]});
      sheets.push({name:"عملکرد انبار",rows:[["انبار","تعداد فاکتور","فروش"],...[...warehouseSales.entries()].map(([id,v])=>[warehouseName.get(id)??"انبار",v.count,v.total])]});
    }
    if (props.canCosts && costCoverageComplete) {
      sheets.push({name:"سود و زیان",rows:[["شاخص","مقدار","واحد"],["بهای تمام‌شده",totalCost,"ریال"],["سود ناخالص",grossProfit,"ریال"],["حاشیه سود ناخالص",grossMarginPercent??0,"درصد"],["درآمد بدون مالیات",currentRevenue,"ریال"],["درآمد بازه قبل",previousRevenue,"ریال"],["تغییر سود نسبت به قبل",profitChange??"نامشخص","درصد"]]});
      sheets.push({name:"سود کالا",rows:[["کالا / خدمت","درآمد","بهای تمام‌شده","سود"],...[...productProfit.entries()].map(([name,v])=>[name,v.revenue,v.cost,v.profit])]});
      sheets.push({name:"سود شعب",rows:[["شعبه","درآمد","بهای تمام‌شده","سود"],...[...branchProfit.entries()].map(([id,v])=>[branchName.get(id)??"شعبه",v.revenue,v.cost,v.profit])]});
      sheets.push({name:"سود انبار",rows:[["انبار","درآمد","بهای تمام‌شده","سود"],...[...warehouseProfit.entries()].map(([id,v])=>[warehouseName.get(id)??"انبار",v.revenue,v.cost,v.profit])]});
      sheets.push({name:"روند ماهانه",rows:[["ماه","درآمد","بهای تمام‌شده","سود"],...[...monthlyProfit.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([month,v])=>[month,v.revenue,v.cost,v.profit])]});
    }
    if (props.canFinance) sheets.push({name:"مالی",rows:[["شاخص","مقدار","واحد"],["دریافتی خالص",netReceived,"ریال"],["مانده مطالبات",outstandingBalance,"ریال"],["تعداد دریافت‌ها",props.receipts.length,"تراکنش"],["مبلغ برگشت",props.reversals.reduce((n,r)=>n+Number(r.amount),0),"ریال"]]});
    if (props.canInventory) sheets.push({name:"گردش انبار",rows:[["شاخص","مقدار","واحد"],["ورودی",movementSummary.in,"واحد کالا"],["خروجی",movementSummary.out,"واحد کالا"],["انتقال",movementSummary.transfer,"واحد کالا"],["تعداد گردش",props.movements.length,"رکورد"]]});
    return sheets;
  }
  function downloadBlob(blob:Blob,filename:string) {
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a"); link.href=url; link.download=filename; link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function exportXlsx() {
    const sheets=workbookSheets();
    if (!sheets.length) return;
    downloadBlob(buildXlsx(sheets),`kasbeman-reports-${props.from}-${props.to}.xlsx`);
  }
  function exportPdf() {
    window.print();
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
      {props.canExport ? <>
        <button className="signout-button" type="button" onClick={exportXlsx}>دانلود Excel</button>
        <button className="signout-button" type="button" onClick={exportCsv}>خروجی CSV</button>
        <button className="signout-button" type="button" onClick={exportPdf}>چاپ / ذخیره PDF</button>
      </> : null}
    </form>
    {!props.rangeValid ? <p className="form-message error">تاریخ شروع باید قبل از تاریخ پایان باشد.</p> : null}
    <p className="reports-period">بازه گزارش: {props.from} تا {props.to} · خروجی Excel شامل شیت‌های مجزا و متناسب با مجوزهای شماست.</p>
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
