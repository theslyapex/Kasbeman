import Link from "next/link";

const modules = [
  ["crm", "مدیریت مشتریان", "از اولین ارتباط تا وفاداری مشتری"],
  ["sales", "فروش و سفارش‌ها", "پیگیری شفاف تمام مراحل فروش"],
  ["inventory", "انبارداری هوشمند", "موجودی دقیق در چند انبار"],
  ["finance", "مالی و فاکتورها", "تصویر روشن از دخل‌وخرج"],
  ["team", "مدیریت تیم", "هماهنگی افراد و مسئولیت‌ها"],
  ["automation", "اتوماسیون کارها", "فرایندهای تکراری، خودکار"],
];

const steps = [
  ["01", "فضای کسب‌وکارت را بساز", "اطلاعات مجموعه و ساختار کاری خودت را تعریف کن."],
  ["02", "ابزارهای موردنیاز را انتخاب کن", "ماژول‌ها را متناسب با نیاز امروزت فعال کن."],
  ["03", "همه‌چیز را یکپارچه پیش ببر", "کارها، مشتریان و گزارش‌ها را در یک محیط دنبال کن."],
];

function Mark() {
  return <span className="ws-mark" aria-hidden="true"><svg viewBox="0 0 48 48" fill="none"><path d="M11 8v32M11 24 29 8M11 24l18 16" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/><path d="M29 8h8v8M29 40h8v-8" stroke="#1CA6A0" strokeWidth="3" strokeLinecap="round"/></svg></span>;
}

function MiniDashboard() {
  return <div className="ws-art">
    <div className="ws-art-orbit ws-orbit-a"/><div className="ws-art-orbit ws-orbit-b"/>
    <div className="ws-float ws-float-top"><span className="ws-live-dot"/> گزارش فروش <b>+۱۸٫۶٪</b></div>
    <div className="ws-dashboard">
      <div className="ws-dash-head"><div className="ws-dash-brand"><Mark/><b>کسبمن</b></div><div className="ws-dash-user"><span>جستجو در کسب‌وکار</span><i>م</i></div></div>
      <div className="ws-dash-body">
        <aside className="ws-dash-nav"><b className="active">▦　داشبورد</b><span>◉　مشتریان</span><span>↗　فروش</span><span>▤　انبار</span><span>▧　مالی</span><span>♧　تیم</span></aside>
        <div className="ws-dash-main"><small>نمای کلی کسب‌وکار / امروز</small><h3>سلام، روزت پربار ✦</h3>
          <div className="ws-stat-row"><div><small>فروش این ماه</small><b>۲۴۸,۶۰۰,۰۰۰</b><em>↗ ۱۲٪ رشد</em></div><div><small>مشتریان فعال</small><b>۱,۲۸۴</b><em>↗ ۸٪ رشد</em></div><div><small>سفارش‌های باز</small><b>۳۸</b><em>در انتظار پیگیری</em></div></div>
          <div className="ws-dash-bottom"><div className="ws-chart"><div className="ws-chart-title"><b>روند فروش</b><small>۶ ماه اخیر</small></div><svg viewBox="0 0 420 150" preserveAspectRatio="none"><defs><linearGradient id="wsfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#27aaa2" stopOpacity=".25"/><stop offset="1" stopColor="#27aaa2" stopOpacity="0"/></linearGradient></defs><path d="M0 125 C40 118 48 84 92 99 S145 65 181 79 S232 40 270 61 S330 18 370 39 S397 17 420 10 V150 H0Z" fill="url(#wsfill)"/><path d="M0 125 C40 118 48 84 92 99 S145 65 181 79 S232 40 270 61 S330 18 370 39 S397 17 420 10" fill="none" stroke="#239f98" strokeWidth="4" strokeLinecap="round"/></svg><div className="ws-months"><span>تیر</span><span>مرداد</span><span>شهریور</span><span>مهر</span><span>آبان</span><span>آذر</span></div></div><div className="ws-tasks"><b>فعالیت‌های اخیر</b><p><i/> سفارش جدید ثبت شد</p><p><i/> مشتری جدید اضافه شد</p><p><i/> فاکتور تأیید شد</p></div></div>
        </div>
      </div>
    </div>
    <div className="ws-float ws-float-bottom"><span>✓</span> همه بخش‌ها هماهنگ و متصل</div>
  </div>;
}

export default function HomePage() {
  return <main className="ws-site">
    <header className="ws-header"><div className="ws-wrap ws-header-inner">
      <Link href="/" className="ws-brand"><Mark/><span><b>کسبمن</b><small>KASBEMAN</small></span></Link>
      <nav><a href="#platform">پلتفرم</a><a href="#modules">امکانات</a><a href="#journey">مسیر شروع</a><a href="#about">درباره ما</a></nav>
      <div className="ws-head-actions"><Link href="/login">ورود</Link><Link href="/signup" className="ws-head-cta">شروع رایگان <span>←</span></Link></div>
    </div></header>

    <section className="ws-hero"><div className="ws-wrap ws-hero-grid">
      <div className="ws-hero-copy"><span className="ws-kicker"><i/> پلتفرم یکپارچه مدیریت کسب‌وکار</span>
        <h1>مدیریت کسب‌وکارت،<br/><strong>با یک نگاه.</strong></h1>
        <p>از مشتری و فروش تا انبار، امور مالی و تیم؛ همه چیز در یک فضای منظم، متصل و همیشه در دسترس.</p>
        <div className="ws-hero-actions"><Link href="/signup" className="ws-button">رایگان شروع کن <span>←</span></Link><a href="#platform" className="ws-quiet-link">کشف امکانات کسبمن <span>⌄</span></a></div>
        <div className="ws-trust-note"><span>✦</span> ساخته‌شده برای کسب‌وکارهایی که رو به رشدند</div>
      </div>
      <MiniDashboard/>
    </div><div className="ws-hero-bottom"><div className="ws-wrap"><span>01</span><i/> یک سیستم، تمام جریان کسب‌وکار</div></div></section>

    <section className="ws-proof" id="platform"><div className="ws-wrap ws-proof-grid">
      <div className="ws-proof-intro"><small>کسبمن در یک نگاه</small><b>مدیریت، یکپارچه‌تر از همیشه</b></div>
      <div><b>یکپارچه</b><span>اطلاعات در یک نقطه</span></div><div><b>ماژولار</b><span>متناسب با نیاز شما</span></div><div><b>قابل توسعه</b><span>همراه با رشد کسب‌وکار</span></div><div><b>فارسی‌محور</b><span>برای کسب‌وکارهای ایران</span></div>
    </div></section>

    <section className="ws-intro"><div className="ws-wrap ws-intro-grid"><div className="ws-section-index"><span>01 / رویکرد کسبمن</span><i>BUSINESS, IN ONE PLACE</i></div><div><span className="ws-kicker">پراکندگی را تمام کن</span><h2>همه بخش‌ها کنار هم؛<br/><strong>تصمیم‌ها شفاف‌تر.</strong></h2><p>وقتی اطلاعات مشتری، فروش، موجودی و امور مالی در ابزارهای جداگانه باشند، دیدن تصویر کامل سخت می‌شود. کسبمن این بخش‌ها را به هم متصل می‌کند تا با نظم بیشتر، کنترل دقیق‌تری روی کارهای روزانه داشته باشی.</p><Link href="/signup" className="ws-inline-link">با کسبمن آشنا شو <span>←</span></Link></div></div></section>

    <section className="ws-showcase"><div className="ws-wrap"><div className="ws-section-heading"><div><span className="ws-kicker">امکانات در خدمت رشد</span><h2>از جزئیات روزانه<br/>تا تصویر بزرگ‌تر.</h2></div><p>ابزارهایی که با هم کار می‌کنند؛ برای اینکه به‌جای جابه‌جایی میان چندین نرم‌افزار، روی اداره کسب‌وکارت تمرکز کنی.</p></div>
      <div className="ws-showcase-grid">
        <article className="ws-showcase-card ws-showcase-large"><div className="ws-showcase-art ws-art-crm"><div className="ws-window-bar"><i/><i/><i/></div><div className="ws-crm-row"><b>مشتریان</b><span>+ افزودن مشتری</span></div><div className="ws-crm-lines"><i/><i/><i/><i/></div><div className="ws-crm-bubble">۱٬۲۸۴ <small>مشتری فعال</small></div></div><div className="ws-showcase-text"><small>01 / CRM</small><h3>رابطه‌ای ماندگار با مشتری</h3><p>اطلاعات، پیگیری‌ها و تاریخچه ارتباط با مشتریان را در یک مسیر منظم مدیریت کن.</p></div></article>
        <article className="ws-showcase-card"><div className="ws-showcase-art ws-art-stock"><div className="ws-stock-box box-one"/><div className="ws-stock-box box-two"/><div className="ws-stock-box box-three"/><div className="ws-stock-label">موجودی انبار <b>به‌روز</b></div></div><div className="ws-showcase-text"><small>02 / INVENTORY</small><h3>کنترل دقیق موجودی</h3><p>چند انبار، انتقال کالا و گزارش گردش موجودی.</p></div></article>
        <article className="ws-showcase-card"><div className="ws-showcase-art ws-art-finance"><div className="ws-finance-sheet"><small>گزارش مالی</small><b>۲۴۸,۶۰۰,۰۰۰</b><span>روند درآمد ماهانه</span><i/></div></div><div className="ws-showcase-text"><small>03 / FINANCE</small><h3>تصویر روشن از امور مالی</h3><p>فاکتورها، حساب‌ها و گزارش‌ها در یک نمای شفاف.</p></div></article>
      </div>
    </div></section>

    <section className="ws-modules" id="modules"><div className="ws-wrap"><div className="ws-section-heading"><div><span className="ws-kicker">یک هسته، ابزارهای متصل</span><h2>هر بخش کسب‌وکار،<br/><strong>در جای خودش.</strong></h2></div><p>با امکانات پایه شروع کن و هر زمان که لازم بود، قابلیت‌های بیشتری را به فضای کاری خودت اضافه کن.</p></div>
      <div className="ws-module-grid">{modules.map(([key,title,desc],i)=><article className="ws-module" key={key}><span className="ws-module-no">0{i+1}</span><div className="ws-module-icon">{["◉","↗","▤","▧","♧","⌘"][i]}</div><h3>{title}</h3><p>{desc}</p><span className="ws-module-arrow">↗</span></article>)}</div>
    </div></section>

    <section className="ws-journey" id="journey"><div className="ws-wrap ws-journey-grid"><div className="ws-journey-copy"><span className="ws-kicker">شروعی ساده و مرحله‌ای</span><h2>یک قدم در هر زمان؛<br/><strong>همراه با رشد تو.</strong></h2><p>برای استفاده از کسبمن لازم نیست همه‌چیز را یک‌باره تغییر بدهی. از نیازهای امروز شروع کن و قدم‌به‌قدم سیستم کاری‌ات را گسترش بده.</p><Link href="/signup" className="ws-inline-link">ساخت فضای کسب‌وکار <span>←</span></Link></div><div className="ws-timeline">{steps.map(([n,t,d])=><div className="ws-step" key={n}><span>{n}</span><div><h3>{t}</h3><p>{d}</p></div></div>)}</div></div></section>

    <section className="ws-about" id="about"><div className="ws-wrap ws-about-grid"><div><span className="ws-kicker">برای امروز و فردای کسب‌وکار</span><h2>فقط یک نرم‌افزار نیست؛<br/><strong>زیرساخت نظم و رشد است.</strong></h2></div><div className="ws-about-points"><p><b>یک تجربه منسجم</b><span>بخش‌های مختلف کسب‌وکار در یک محیط هماهنگ.</span></p><p><b>قابل گسترش</b><span>ساختاری ماژولار که با نیازهای جدید همراه می‌شود.</span></p><p><b>داده‌های قابل اتکا</b><span>اطلاعات منظم برای تصمیم‌گیری آگاهانه‌تر.</span></p></div></div></section>

    <section className="ws-cta"><div className="ws-wrap ws-cta-inner"><div><span className="ws-kicker">قدم بعدی را بردار</span><h2>وقتشه کسب‌وکارت<br/><strong>منظم‌تر پیش بره.</strong></h2><p>کسبمن؛ کسب‌وکارت، یک قدم جلوتر.</p></div><Link href="/signup" className="ws-button ws-button-light">شروع رایگان با کسبمن <span>←</span></Link><div className="ws-cta-mark">K</div></div></section>

    <footer className="ws-footer"><div className="ws-wrap ws-footer-main"><Link href="/" className="ws-brand"><Mark/><span><b>کسبمن</b><small>KASBEMAN</small></span></Link><p>یک فضای یکپارچه برای مدیریت بهتر کسب‌وکار.</p><div><Link href="/login">ورود</Link><Link href="/signup">ثبت‌نام</Link><a href="#modules">امکانات</a></div></div><div className="ws-wrap ws-footer-bottom"><span>© {new Date().getFullYear()} کسبمن. تمامی حقوق محفوظ است.</span><span>کسب‌وکارت، یک قدم جلوتر.</span></div></footer>
  </main>;
}
