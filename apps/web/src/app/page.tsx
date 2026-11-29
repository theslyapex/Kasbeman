import Link from "next/link";

const features = [
  { icon: "dashboard-layout", title: "نمای یکپارچه", description: "وضعیت کسب‌وکارت را از یک نقطه ببین؛ بدون پراکندگی بین ابزارها.", tone: "cyan", size: "feature-wide" },
  { icon: "crm", title: "ارتباط با مشتری", description: "سرنخ‌ها، مشتریان و پیگیری‌ها را منظم نگه دار.", tone: "blue", size: "" },
  { icon: "warehouse", title: "انبار و موجودی", description: "موجودی، گردش کالا و انبارها را شفاف مدیریت کن.", tone: "violet", size: "" },
  { icon: "invoice", title: "مالی و فاکتورها", description: "فاکتور و ثبت‌های مالی در کنار عملیات روزانه.", tone: "amber", size: "" },
  { icon: "workflow", title: "فرآیندهای هوشمند", description: "کارهای تکراری را به گردش‌کارهای قابل تنظیم تبدیل کن.", tone: "mint", size: "feature-wide" },
];

const modules = [
  ["task", "وظایف و پیگیری"],
  ["teamwork", "تیم و دسترسی‌ها"],
  ["statistics", "گزارش‌گیری"],
  ["support", "تیکت و پشتیبانی"],
  ["shop", "فروش و سفارش‌ها"],
  ["calendar", "یادآوری و زمان‌بندی"],
];

function BrandMark() {
  return (
    <span className="km-mark" aria-hidden="true">
      <svg viewBox="0 0 48 48" fill="none">
        <path d="M10 8v32M10 24 28 8M10 24l18 16M28 8h10v10M28 40h10V30" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M34 14 42 8M34 34l8 6" stroke="#55D9E7" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    </span>
  );
}

function Icon({ name }: { name: string }) {
  return <img className="k-icon" src={`https://img.icons8.com/ios/50/9bb4cc/${name}.png`} alt="" aria-hidden="true" loading="lazy" />;
}

export default function HomePage() {
  return (
    <main className="landing">
      <header className="landing-header">
        <div className="landing-container nav-inner">
          <Link className="brand-lockup" href="/" aria-label="کسبمن، صفحه اصلی">
            <BrandMark />
            <span className="brand-name">کسبمن<span className="brand-en">KASBEMAN</span></span>
          </Link>
          <nav className="main-nav" aria-label="ناوبری اصلی">
            <a href="#features">امکانات</a>
            <a href="#modules">ماژول‌ها</a>
            <a href="#about">درباره کسبمن</a>
          </nav>
          <div className="nav-actions">
            <Link className="nav-login" href="/login">ورود</Link>
            <Link className="nav-cta" href="/signup">شروع رایگان <span>←</span></Link>
          </div>
        </div>
      </header>

      <section className="landing-hero">
        <div className="hero-glow hero-glow-a" />
        <div className="hero-glow hero-glow-b" />
        <div className="landing-container hero-layout">
          <div className="hero-content">
            <div className="hero-label"><span className="label-spark">✦</span> مرکز فرماندهی کسب‌وکار تو</div>
            <h1>هر بخش از کسب‌وکارت،<br /><span>در یک مسیر روشن.</span></h1>
            <p className="hero-lead">از مشتری و فروش تا انبار، مالی و تیم؛ کسبمن ابزارهای مدیریت کسب‌وکار را در یک فضای منظم کنار هم قرار می‌دهد.</p>
            <div className="hero-buttons">
              <Link className="button-primary" href="/signup">ساخت حساب رایگان <span>←</span></Link>
              <Link className="button-quiet" href="/login">ورود به حساب کاربری</Link>
            </div>
            <div className="hero-proof">
              <span className="proof-icon">✓</span>
              <span>شروع ساده</span><i />
              <span>ساختار ماژولار</span><i />
              <span>مناسب رشد کسب‌وکار</span>
            </div>
          </div>

          <div className="dashboard-art" aria-label="پیش‌نمایش مفهومی داشبورد کسبمن">
            <div className="art-orbit orbit-a" /><div className="art-orbit orbit-b" />
            <div className="dashboard-window">
              <div className="window-top">
                <div className="window-brand"><BrandMark /><b>کسبمن</b></div>
                <div className="window-dots"><span /><span /><span /></div>
              </div>
              <div className="window-body">
                <aside className="mock-sidebar">
                  <div className="mock-side-active"><span>▦</span></div><div>◫</div><div>♧</div><div>▤</div><div>⌘</div>
                </aside>
                <div className="mock-main">
                  <div className="mock-welcome"><div><small>داشبورد مدیریت</small><strong>نمای کلی کسب‌وکار</strong></div><span className="mock-date">امروز</span></div>
                  <div className="mock-stats">
                    <div className="mock-stat"><small>فروش ثبت‌شده</small><b>۲۴٫۸ <em>میلیون</em></b><span className="stat-up">↗ روند رو به رشد</span></div>
                    <div className="mock-stat"><small>مشتریان فعال</small><b>۱۲۸</b><span className="stat-neutral">در این ماه</span></div>
                  </div>
                  <div className="mock-chart-card"><div className="chart-head"><b>گزارش عملکرد</b><small>نمای هفتگی</small></div><div className="chart-bars"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div><div className="chart-labels"><span>ش</span><span>ی</span><span>د</span><span>س</span><span>چ</span><span>پ</span><span>ج</span></div></div>
                  <div className="mock-bottom"><span>آخرین فعالیت‌ها</span><div><i /> ثبت سفارش جدید <small>همین الان</small></div><div><i /> به‌روزرسانی موجودی <small>۱۰ دقیقه پیش</small></div></div>
                </div>
              </div>
            </div>
            <div className="floating-chip chip-top"><span>✦</span> همه‌چیز هماهنگ</div>
            <div className="floating-chip chip-bottom"><span>↗</span> یک قدم جلوتر</div>
          </div>
        </div>
        <div className="hero-bottom-line" />
      </section>

      <section className="feature-section" id="features">
        <div className="landing-container">
          <div className="section-intro">
            <span className="section-overline">یک پلتفرم، چندین امکان</span>
            <h2>مدیریت پراکنده را <span>یکپارچه کن.</span></h2>
            <p>ابزارهایی که هر روز به آن‌ها نیاز داری، در یک تجربه هماهنگ و قابل توسعه.</p>
          </div>
          <div className="feature-grid">
            {features.map((feature) => (
              <article className={`feature-card ${feature.size} tone-${feature.tone}`} key={feature.title}>
                <div className="feature-card-top"><span className="feature-icon"><Icon name={feature.icon} /></span><span className="feature-arrow">↗</span></div>
                <h3>{feature.title}</h3><p>{feature.description}</p>
                <div className="feature-decoration" aria-hidden="true" />
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="modules-section" id="modules">
        <div className="landing-container modules-layout">
          <div className="modules-copy">
            <span className="section-overline">از امروز تا فردا</span>
            <h2>با نیاز امروز شروع کن،<br /><span>برای فردا آماده باش.</span></h2>
            <p>کسبمن با ساختار ماژولار طراحی شده تا بتوانی امکانات موردنیازت را مرحله‌به‌مرحله گسترش بدهی.</p>
            <Link className="text-link" href="/signup">آشنایی با کسبمن <span>←</span></Link>
          </div>
          <div className="module-list">
            {modules.map(([icon, title]) => <div className="module-item" key={title}><span className="module-icon"><Icon name={icon} /></span><b>{title}</b><span className="module-chevron">↗</span></div>)}
          </div>
        </div>
      </section>

      <section className="final-cta" id="about">
        <div className="landing-container cta-inner">
          <div><span className="section-overline">شروع مسیر تازه</span><h2>وقتشه کسب‌وکارت<br /><span>یک قدم جلوتر باشه.</span></h2></div>
          <Link className="button-primary cta-button" href="/signup">ساخت حساب رایگان <span>←</span></Link>
        </div>
      </section>

      <footer className="landing-footer">
        <div className="landing-container footer-inner">
          <Link className="brand-lockup" href="/"><BrandMark /><span className="brand-name">کسبمن<span className="brand-en">KASBEMAN</span></span></Link>
          <span>کسب‌وکارت، یک قدم جلوتر.</span>
          <small>© {new Date().getFullYear()} کسبمن. تمامی حقوق محفوظ است.</small>
        </div>
      </footer>
    </main>
  );
}
