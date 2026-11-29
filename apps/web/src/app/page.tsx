import Link from "next/link";

const capabilities = [
  { icon: "business", number: "01", title: "همه‌چیز در یک نگاه", body: "نمای مدیریتی شفاف از فروش، مشتریان، موجودی، کارها و اتفاق‌های مهم کسب‌وکارت." },
  { icon: "customer", number: "02", title: "مشتری‌ها را بهتر بشناس", body: "از اولین سرنخ تا خرید و پشتیبانی، ارتباط با مشتری را در یک مسیر منظم دنبال کن." },
  { icon: "warehouse", number: "03", title: "کنترل دقیق عملیات", body: "انبارها، فاکتورها، سفارش‌ها و تیم را با اطلاعات به‌روز مدیریت کن." },
];

const modules: [string, string, string][] = [
  ["customer", "مدیریت مشتریان", "CRM"],
  ["shop", "فروش و سفارش‌ها", "SALES"],
  ["warehouse", "انبارداری چندگانه", "INVENTORY"],
  ["invoice", "مالی و فاکتورها", "FINANCE"],
  ["team", "تیم و منابع انسانی", "TEAM"],
  ["workflow", "اتوماسیون فرایندها", "WORKFLOW"],
  ["support", "تیکت و پشتیبانی", "SUPPORT"],
  ["analytics", "گزارش‌ساز مدیریتی", "REPORTS"],
];

function BrandMark() {
  return (
    <span className="brand-symbol" aria-hidden="true">
      <svg viewBox="0 0 44 44" fill="none">
        <path d="M10 7v30M10 22 27 7M10 22l17 15" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
        <path d="M27 7h8v8M27 37h8v-8" stroke="#1CA8B7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
      </svg>
    </span>
  );
}

function Icon({ name }: { name: string }) {
  return <img className="icon8" src={`https://img.icons8.com/fluency-systems-regular/48/24364b/${name}.png`} alt="" aria-hidden="true" loading="lazy"/>;
}

function DashboardPreview() {
  return (
    <div className="product-stage" aria-label="پیش‌نمایش محیط مدیریت کسبمن">
      <div className="stage-note stage-note-one"><span className="note-dot mint"/> گزارش امروز <b>آماده است</b></div>
      <div className="stage-note stage-note-two"><span className="note-check">✓</span> همه بخش‌ها هماهنگ</div>
      <div className="product-window">
        <div className="product-topbar">
          <div className="product-brand"><BrandMark/><b>کسبمن</b></div>
          <div className="product-top-actions"><span>جستجو در کسب‌وکار</span><i>⌕</i><i>◌</i><i className="avatar">م</i></div>
        </div>
        <div className="product-content">
          <aside className="product-sidebar">
            <div className="sidebar-active"><Icon name="dashboard"/> <span>داشبورد</span></div>
            <div><Icon name="customer"/> <span>مشتریان</span></div>
            <div><Icon name="shop"/> <span>فروش و سفارش</span></div>
            <div><Icon name="warehouse"/> <span>انبار</span></div>
            <div><Icon name="invoice"/> <span>امور مالی</span></div>
            <div><Icon name="team"/> <span>تیم</span></div>
          </aside>
          <div className="product-main">
            <div className="product-heading"><div><small>شنبه، ۹ آذر ۱۴۰۵</small><h3>صبح بخیر، مدیر کسب‌وکار 👋</h3><p>این خلاصه‌ای از وضعیت امروز مجموعه توست.</p></div><button>＋ ثبت مورد جدید</button></div>
            <div className="metric-grid">
              <div className="metric"><span>فروش این ماه</span><b>۲۴۸,۶۰۰,۰۰۰</b><small className="metric-up">↗ ۱۲٪ نسبت به ماه قبل</small><div className="metric-line line-a"/></div>
              <div className="metric"><span>مشتریان فعال</span><b>۱,۲۸۴</b><small className="metric-up">↗ ۸٪ رشد</small><div className="metric-line line-b"/></div>
              <div className="metric"><span>سفارش‌های باز</span><b>۳۸</b><small className="metric-muted">نیازمند پیگیری</small><div className="metric-line line-c"/></div>
            </div>
            <div className="product-lower">
              <div className="sales-panel"><div className="panel-title"><b>روند فروش</b><span>۶ ماه اخیر⌄</span></div><div className="sales-chart"><div className="chart-y"><i>۲۵۰</i><i>۲۰۰</i><i>۱۵۰</i><i>۱۰۰</i></div><div className="chart-plot"><svg viewBox="0 0 420 140" preserveAspectRatio="none"><defs><linearGradient id="salesFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#28b7bd" stopOpacity=".22"/><stop offset="1" stopColor="#28b7bd" stopOpacity="0"/></linearGradient></defs><path d="M0 112 C30 105 45 85 76 94 S120 62 151 76 S196 52 226 64 S267 30 302 48 S354 20 420 12 V140 H0Z" fill="url(#salesFill)"/><path d="M0 112 C30 105 45 85 76 94 S120 62 151 76 S196 52 226 64 S267 30 302 48 S354 20 420 12" fill="none" stroke="#20a9b5" strokeWidth="3" strokeLinecap="round"/></svg><div className="chart-x"><i>تیر</i><i>مرداد</i><i>شهریور</i><i>مهر</i><i>آبان</i><i>آذر</i></div></div></div></div>
              <div className="activity-panel"><div className="panel-title"><b>فعالیت‌های اخیر</b><span>مشاهده همه</span></div><div className="activity-row"><i className="activity-icon aqua">↗</i><div><b>سفارش جدید ثبت شد</b><small>فروشگاه مرکزی</small></div><time>۱۰ دقیقه</time></div><div className="activity-row"><i className="activity-icon peach">◎</i><div><b>مشتری جدید اضافه شد</b><small>واحد فروش</small></div><time>۳۵ دقیقه</time></div><div className="activity-row"><i className="activity-icon lilac">✓</i><div><b>فاکتور تأیید شد</b><small>امور مالی</small></div><time>۱ ساعت</time></div></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <main className="kasbeman-site">
      <header className="site-header">
        <div className="site-container header-inner">
          <Link href="/" className="site-brand"><BrandMark/><span><b>کسبمن</b><small>KASBEMAN</small></span></Link>
          <nav className="site-nav"><a href="#platform">پلتفرم</a><a href="#modules">امکانات</a><a href="#how">نحوه کار</a><a href="#about">درباره کسبمن</a></nav>
          <div className="header-actions"><Link href="/login" className="login-link">ورود</Link><Link href="/signup" className="header-cta">شروع رایگان <span>←</span></Link></div>
        </div>
      </header>

      <section className="hero-section">
        <div className="site-container">
          <div className="hero-copy">
            <div className="hero-eyebrow"><span/> مدیریت هوشمند، برای کسب‌وکارهای رو به رشد</div>
            <h1>کسب‌وکارت را<br/><em>یک قدم جلوتر</em> ببر.</h1>
            <p>مشتری، فروش، انبار، مالی و تیم؛ همه ابزارهای مهم کسب‌وکارت در یک فضای یکپارچه، ساده و قابل توسعه.</p>
            <div className="hero-actions"><Link href="/signup" className="primary-cta">رایگان شروع کن <span>←</span></Link><a href="#platform" className="text-cta">با کسبمن آشنا شو <span>⌄</span></a></div>
            <div className="hero-caption"><span className="caption-line"/> یک سیستم منسجم برای مدیریت بهتر، تصمیم‌های دقیق‌تر و رشد پایدار</div>
          </div>
          <DashboardPreview/>
          <div className="hero-index"><b>01</b><span/> پلتفرم یکپارچه مدیریت کسب‌وکار</div>
        </div>
      </section>

      <section className="proof-strip" id="platform">
        <div className="site-container proof-inner"><div><b>یکپارچه</b><span>همه بخش‌ها در یک محیط</span></div><i/><div><b>ماژولار</b><span>متناسب با نیاز هر کسب‌وکار</span></div><i/><div><b>قابل توسعه</b><span>آماده رشد در آینده</span></div><i/><div><b>فارسی‌محور</b><span>طراحی‌شده برای بازار ایران</span></div></div>
      </section>

      <section className="intro-section">
        <div className="site-container intro-layout"><div className="section-side"><span className="eyebrow-number">01 / چرا کسبمن</span><span className="side-vertical">BUSINESS MANAGEMENT PLATFORM</span></div><div className="intro-main"><span className="section-kicker">مدیریت، بدون پراکندگی</span><h2>به‌جای چندین ابزار جدا،<br/><strong>یک تصویر کامل داشته باش.</strong></h2><p>وقتی اطلاعات مشتری، فروش، موجودی و امور مالی در ابزارهای مختلف پخش شده باشند، تصمیم‌گیری سخت می‌شود. کسبمن این بخش‌ها را کنار هم قرار می‌دهد تا کنترل بیشتری روی جریان روزانه کسب‌وکارت داشته باشی.</p><div className="intro-link"><Link href="/signup">شروع تجربه کسبمن <span>←</span></Link></div></div></div>
      </section>

      <section className="capabilities-section">
        <div className="site-container"><div className="section-heading"><div><span className="section-kicker">آنچه برای مدیریت لازم داری</span><h2>از کارهای روزمره<br/>تا تصمیم‌های بزرگ.</h2></div><p>یک هسته مرکزی، مجموعه‌ای از ابزارهای هماهنگ و فضایی که با بزرگ‌تر شدن کسب‌وکارت همراهت می‌ماند.</p></div>
          <div className="capability-grid">{capabilities.map((item)=><article className="capability-card" key={item.number}><div className="capability-top"><span>{item.number}</span><Icon name={item.icon}/></div><h3>{item.title}</h3><p>{item.body}</p><div className="capability-bottom"><span>بیشتر بدانید</span><b>↗</b></div></article>)}</div>
        </div>
      </section>

      <section className="modules-section" id="modules"><div className="site-container"><div className="modules-heading"><div><span className="section-kicker">یک پلتفرم، ماژول‌های متصل</span><h2>هر بخش کسب‌وکار،<br/><strong>در جای درست خودش.</strong></h2></div><p>از امکانات پایه شروع کن و هر زمان که نیاز داشتی، بخش‌های بیشتری را به سیستم مدیریتت اضافه کن.</p></div><div className="modules-grid">{modules.map(([icon,title,code],i)=><div className="module-card" key={code}><div className="module-card-head"><span>{String(i+1).padStart(2,"0")}</span><Icon name={icon}/></div><b>{title}</b><small>{code}</small><span className="module-arrow">↗</span></div>)}</div></div></section>

      <section className="workflow-section" id="how"><div className="site-container workflow-layout"><div className="workflow-copy"><span className="section-kicker">شروعی ساده، مسیری روشن</span><h2>مدیریت بهتر،<br/><strong>قدم‌به‌قدم.</strong></h2><p>قرار نیست از روز اول همه‌چیز را تغییر بدهی. کسبمن کمک می‌کند آرام و مرحله‌ای، کارها را منظم‌تر کنی.</p><Link href="/signup" className="workflow-link">حساب کاربری بساز <span>←</span></Link></div><div className="workflow-steps"><div className="workflow-step"><span>۱</span><div><b>فضای کسب‌وکارت را بساز</b><p>اطلاعات اولیه و ساختار مجموعه را تعریف کن.</p></div></div><div className="workflow-step"><span>۲</span><div><b>ابزارهای موردنیازت را فعال کن</b><p>ماژول‌ها را متناسب با روش کار خودت انتخاب کن.</p></div></div><div className="workflow-step"><span>۳</span><div><b>همه‌چیز را یکپارچه مدیریت کن</b><p>اطلاعات را دنبال کن و با دید روشن‌تر تصمیم بگیر.</p></div></div></div></div></section>

      <section className="closing-section" id="about"><div className="site-container closing-inner"><div><span className="section-kicker">مسیر رشد از همین‌جا شروع می‌شود</span><h2>آماده‌ای کسب‌وکارت<br/><strong>منظم‌تر پیش برود؟</strong></h2><p>کسبمن؛ کسب‌وکارت، یک قدم جلوتر.</p></div><Link href="/signup" className="closing-cta">شروع رایگان با کسبمن <span>←</span></Link><div className="closing-watermark">K</div></div></section>

      <footer className="site-footer"><div className="site-container footer-main"><Link href="/" className="site-brand"><BrandMark/><span><b>کسبمن</b><small>KASBEMAN</small></span></Link><p>یک فضای یکپارچه برای مدیریت بهتر کسب‌وکار.</p><div className="footer-links"><Link href="/login">ورود</Link><Link href="/signup">ثبت‌نام</Link><a href="#modules">امکانات</a></div></div><div className="site-container footer-bottom"><span>© {new Date().getFullYear()} کسبمن. تمامی حقوق محفوظ است.</span><span>کسب‌وکارت، یک قدم جلوتر.</span></div></footer>
    </main>
  );
}
