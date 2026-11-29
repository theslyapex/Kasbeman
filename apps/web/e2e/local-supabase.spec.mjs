import { createRequire } from "node:module";

if (!process.env.PLAYWRIGHT_CLI_PATH) {
  throw new Error("PLAYWRIGHT_CLI_PATH is required.");
}

const require = createRequire(process.env.PLAYWRIGHT_CLI_PATH);
const { test, expect } = require("@playwright/test");

test("web signup, workspace, CRM customer and ticket flow against local Supabase", async ({ page }) => {
  const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `kasbeman-web-e2e-${runId}@example.com`;
  const password = `Web-E2E-${runId}-Aa9!`;
  const businessName = "کسب‌وکار آزمایش وب";
  const businessSlug = `kasbeman-web-e2e-${runId}`;
  const customerName = "مشتری آزمایش وب";
  const ticketTitle = "پیگیری سفارش آزمایشی";
  const ticketComment = "پیام آزمایشی از رابط وب";
  const productName = "کالای آزمایشی وب";
  const invoiceNumber = `INV-${runId}`;
  const taskTitle = "وظیفه آزمایش تقویم";


  await page.goto("/signup");
  await page.getByLabel("ایمیل", { exact: true }).fill(email);
  await page.getByLabel("رمز عبور", { exact: true }).fill(password);
  await page.getByLabel("تکرار رمز عبور", { exact: true }).fill(password);
  await page.getByRole("button", { name: "ایجاد حساب کسبمن" }).click();

  await expect(page).toHaveURL(/dashboard(?:\?.*)?$/);
  await expect(page.getByRole("heading", { name: "فضای کاری تو" })).toBeVisible();
  await page.getByRole("link", { name: "ساخت اولین کسب‌وکار" }).click();

  await page.getByLabel("نام کسب‌وکار").fill(businessName);
  await page.getByLabel("شناسه لاتین کسب‌وکار").fill(businessSlug);
  await page.getByRole("button", { name: "ساخت فضای کاری" }).click();

  await expect(page).toHaveURL(/dashboard\?created=1$/);
  await expect(page.getByRole("heading", { name: businessName })).toBeVisible();
  const createdBusiness = page.locator(".business-item").filter({ has: page.getByRole("heading", { name: businessName }) });
  await createdBusiness.getByRole("link", { name: "ورود به میزکار" }).click();
  await expect(page).toHaveURL(/dashboard\/[^/?]+$/);
  await page.getByRole("link", { name: "تنظیمات کسب‌وکار" }).click();
  await expect(page.getByRole("heading", { name: /تنظیمات کسب‌وکار/ })).toBeVisible();
  await expect(page.locator('input[name="name"]')).toHaveValue(businessName);
  await expect(page.locator('input[name="slug"]')).toHaveValue(businessSlug);
  await page.getByRole("button", { name: "ذخیره تنظیمات" }).click();
  await expect(page.getByRole("status")).toContainText("تنظیمات کسب‌وکار به‌روزرسانی شد.");
  await page.getByRole("link", { name: "مشتریان" }).click();

  await expect(page.getByRole("heading", { name: new RegExp(`مدیریت مشتریان ${businessName}`) })).toBeVisible();
  await page.getByRole("button", { name: "+ مشتری جدید" }).click();
  await page.getByLabel("نام مشتری *").fill(customerName);
  await page.getByLabel("شماره تماس").fill("09120000000");
  await page.getByLabel("ایمیل").fill(`customer-${runId}@example.com`);
  await page.getByRole("button", { name: "ثبت مشتری" }).click();
  await expect(page.getByRole("heading", { name: customerName })).toBeVisible();
  await page.getByRole("link", { name: "جست‌وجوی سراسری" }).click();
  await page.getByPlaceholder("مثلاً نام مشتری یا شماره فاکتور").fill(customerName);
  await page.getByRole("button", { name: "جست‌وجو" }).click();
  await expect(page.getByRole("link", { name: new RegExp(customerName) })).toBeVisible();

  await page.getByRole("link", { name: "مرکز تیکت" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`مرکز تیکت ${businessName}`) })).toBeVisible();
  await page.getByRole("button", { name: "+ تیکت جدید" }).click();
  await page.getByLabel("عنوان").fill(ticketTitle);
  await page.getByLabel("شرح درخواست").fill("آزمون انتها به انتهای ثبت و پیگیری درخواست");
  await page.getByLabel("مشتری (اختیاری)").selectOption({ label: customerName });
  await page.getByRole("button", { name: "ثبت تیکت" }).click();
  await expect(page.getByRole("heading", { name: ticketTitle })).toBeVisible();

  await page.getByPlaceholder("پیام خود را بنویسید...").fill(ticketComment);
  await page.getByRole("button", { name: "ارسال پیام" }).click();
  await expect(page.getByText(ticketComment)).toBeVisible();

  await page.getByRole("link", { name: "کالاها و خدمات" }).click();
  await expect(page.getByRole("heading", { name: new RegExp("کالاها و خدمات " + businessName) })).toBeVisible();
  await page.getByRole("button", { name: "+ کالای جدید" }).click();
  await page.getByLabel("نام کالا یا خدمت *").fill(productName);
  await page.getByLabel("قیمت فروش (ریال) *").fill("1000");
  await page.getByLabel("قیمت خرید (ریال)").fill("500");
  await page.getByRole("button", { name: "ثبت کالا یا خدمت" }).click();
  await expect(page.getByText(productName)).toBeVisible();

  await page.getByRole("link", { name: "انبار و موجودی" }).click();
  await page.getByRole("button", { name: "+ ثبت گردش موجودی" }).click();
  await page.getByLabel("نوع عملیات").selectOption("in");
  const stockProductSelect = page.locator('select[name="productId"]');
  await expect(stockProductSelect.locator("option", { hasText: productName })).toHaveCount(1);
  await stockProductSelect.selectOption({ label: productName });
  await page.getByLabel("مقدار").fill("20");
  await page.getByLabel("شعبه مقصد").selectOption({ index: 0 });
  await page.getByLabel("انبار مقصد").selectOption({ index: 1 });
  await page.getByRole("button", { name: "ثبت عملیات" }).click();
  await expect(page.getByText("گردش موجودی ثبت شد و مانده انبار به‌روزرسانی شد.")).toBeVisible();

  await page.getByRole("link", { name: "فروش و فاکتورها" }).click();
  await page.getByRole("button", { name: "+ فاکتور جدید" }).click();
  await page.getByLabel("شماره فاکتور").fill(invoiceNumber);
  await page.locator('select[name="branchId"]').selectOption({ index: 0 });
  await page.locator('select[name="warehouseId"]').selectOption({ index: 0 });
  await page.getByLabel("مشتری (اختیاری)").selectOption({ label: customerName });
  await page.getByLabel("کالا یا خدمت").selectOption({ label: productName });
  await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click();
  await expect(page.getByText(invoiceNumber)).toBeVisible();
  await page.getByRole("button", { name: "تأیید و کسر موجودی" }).click();
  await expect(page.getByText("فاکتور تأیید شد و موجودی کالاهای انبار به‌روزرسانی شد.")).toBeVisible();
  await page.getByRole("button", { name: "ثبت دریافت وجه" }).click();
  await page.getByLabel("مبلغ دریافتی (ریال)").fill("400");
  await page.getByLabel("روش پرداخت").selectOption("card");
  await page.getByLabel("شماره پیگیری (اختیاری)").fill("E2E-PAY-001");
  await page.getByRole("button", { name: "ثبت دریافت" }).click();
  await expect(page.getByText("دریافت وجه با موفقیت ثبت شد.")).toBeVisible();
  await expect(page.getByText("دریافتی:").locator("..")).toContainText("۴۰۰");
  await page.getByText("برگشت دریافت").click();
  await page.getByPlaceholder("علت برگشت دریافت").fill("آزمون برگشت وجه");
  await page.getByRole("button", { name: "ثبت برگشت" }).click();
  await expect(page.getByText("برگشت دریافت ثبت شد؛ سوابق قبلی حذف نشده‌اند.")).toBeVisible();
  await expect(page.getByText(/برگشت‌شده: آزمون برگشت وجه/)).toBeVisible();
  await page.getByRole("link", { name: "وظایف و یادآورها" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`وظایف و یادآورهای ${businessName}`) })).toBeVisible();
  await page.getByRole("button", { name: "+ وظیفه جدید" }).click();
  await page.getByLabel("عنوان وظیفه").fill(taskTitle);
  await page.getByLabel("توضیحات").fill("بررسی فیلتر وظایف شخصی و تقویم هفتگی");
  await page.getByLabel("مسئول").selectOption({ index: 1 });
  const taskDue = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
  const localDateTime = (date) => {
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  };
  const taskReminder = new Date(taskDue.getTime() - 60 * 60 * 1000);
  await page.getByLabel("موعد انجام").fill(localDateTime(taskDue));
  await page.getByLabel("زمان یادآوری").fill(localDateTime(taskReminder));
  await page.getByRole("button", { name: "ثبت وظیفه" }).click();
  await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "مسئولیت من" }).click();
  await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "تقویم هفتگی" }).click();
  const mondayOf = (date) => {
    const day = new Date(date);
    day.setHours(0, 0, 0, 0);
    day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
    return day;
  };
  if (mondayOf(taskDue) > mondayOf(new Date())) {
    await page.getByRole("button", { name: "هفته بعد" }).click();
  }
  await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "فهرست" }).click();

  await page.getByRole("link", { name: "حسابداری" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`حسابداری ${businessName}`) })).toBeVisible();
  await expect(page.getByRole("heading", { name: "تراز آزمایشی" })).toBeVisible();
  await page.getByRole("button", { name: "+ سند جدید" }).click();
  const journalNumber = `JV-E2E-${runId}`;
  await page.getByLabel("شماره سند").fill(journalNumber);
  await page.getByLabel("تاریخ سند").fill(new Date().toISOString().slice(0, 10));
  await page.getByLabel("شرح سند").fill("ثبت آزمایشی سند دوطرفه متوازن");
  const journalRows = page.locator(".accounting-line-row");
  await journalRows.nth(0).locator("select").selectOption({ label: "1010 · صندوق و بانک" });
  await journalRows.nth(0).getByLabel("شرح ردیف").fill("افزایش موجودی صندوق");
  await journalRows.nth(0).getByLabel("بدهکار (ریال)").fill("100.25");
  await journalRows.nth(1).locator("select").selectOption({ label: "3010 · سرمایه" });
  await journalRows.nth(1).getByLabel("شرح ردیف").fill("آورده مالک");
  await journalRows.nth(1).getByLabel("بستانکار (ریال)").fill("100.25");
  await expect(page.getByText("تراز برقرار است")).toBeVisible();
  await page.getByRole("button", { name: "ذخیره پیش‌نویس" }).click();
  await expect(page.getByText(journalNumber)).toBeVisible();
  await page.getByRole("button", { name: "ثبت قطعی سند" }).click();
  await expect(page.getByText("قطعی‌شده").first()).toBeVisible();
  await expect(page.getByText("تراز گزارش برقرار است")).toBeVisible();

  await page.getByRole("link", { name: "گزارش‌ها" }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`گزارش‌های مدیریتی ${businessName}`) })).toBeVisible();
  const xlsxDownloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "دانلود Excel" }).click();
  const xlsxDownload = await xlsxDownloadPromise;
  expect(xlsxDownload.suggestedFilename()).toMatch(/\\.xlsx$/);
  const xlsxStream = await xlsxDownload.createReadStream();
  const xlsxChunks = [];
  for await (const chunk of xlsxStream) xlsxChunks.push(chunk);
  const xlsxBuffer = Buffer.concat(xlsxChunks);
  expect(xlsxBuffer.subarray(0, 4).toString("hex")).toBe("504b0304");
  expect(xlsxBuffer.includes(Buffer.from("xl/workbook.xml"))).toBeTruthy();
  expect(xlsxBuffer.includes(Buffer.from("سود و زیان"))).toBeTruthy();

  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".reports-filter")).toHaveCSS("display", "none");
  await expect(page.locator(".dashboard-heading")).toHaveCSS("display", "block");
  await page.emulateMedia({ media: "screen" });

  await page.getByRole("button", { name: "خروج از حساب" }).click();
  await expect(page).toHaveURL(/login$/);
  await page.getByLabel("ایمیل", { exact: true }).fill(email);
  await page.getByLabel("رمز عبور", { exact: true }).fill(password);
  await page.getByRole("button", { name: "ورود به حساب" }).click();
  await expect(page).toHaveURL(/dashboard(?:\?.*)?$/);
  await expect(page.getByRole("heading", { name: businessName })).toBeVisible();
});
