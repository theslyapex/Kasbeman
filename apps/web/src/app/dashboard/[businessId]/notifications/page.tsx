import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { markNotificationReadAction } from "@/app/actions/notifications";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { WorkspaceNavigation } from "../workspace-navigation";

export const dynamic="force-dynamic";
export const metadata={title:"مرکز اعلان‌ها"};
const dateLabel=(value:string)=>new Date(value).toLocaleString("fa-IR",{dateStyle:"medium",timeStyle:"short"});

export default async function NotificationsPage({params}:{params:Promise<{businessId:string}>}) {
 const {businessId}=await params;
 const supabase=await createSupabaseServerClient();
 const {data:auth,error:authError}=await supabase.auth.getUser();
 if(authError||!auth.user) redirect("/login");
 const {data:business,error:businessError}=await supabase.from("businesses")
  .select("id,name").eq("id",businessId).maybeSingle();
 if(businessError||!business) notFound();
 const {data:notifications,error}=await supabase.from("notifications")
  .select("id,notification_type,title,body,href,created_at,read_at")
  .eq("business_id",businessId).eq("user_id",auth.user.id)
  .order("created_at",{ascending:false}).limit(100);
 const unread=(notifications??[]).filter(item=>!item.read_at).length;
 return <main className="dashboard-shell">
  <header className="dashboard-topbar">
   <Link className="brand" href="/dashboard"><span className="brand-mark">ک</span><span>کسبمن</span></Link>
   <form action={signOutAction}><button className="signout-button" type="submit">خروج از حساب</button></form>
  </header>
  <WorkspaceNavigation businessId={businessId} active="notifications"/>
  <section className="dashboard-heading">
   <span className="section-kicker">NOTIFICATION CENTER</span>
   <h1>مرکز اعلان‌های {business.name}</h1>
   <p>{unread.toLocaleString("fa-IR")} اعلان خوانده‌نشده</p>
   <div className="dashboard-shortcuts"><Link className="back-link" href={`/dashboard/${businessId}`}>بازگشت به نمای کلی</Link></div>
  </section>
  <section className="notification-list" aria-live="polite">
   {error?<div className="team-card">دریافت اعلان‌ها انجام نشد. اتصال و دسترسی را بررسی کنید.</div>
   :!notifications?.length?<div className="team-card notification-empty">اعلان تازه‌ای برای این فضای کاری وجود ندارد.</div>
   :notifications.map(item=><article className={`notification-card${item.read_at?" is-read":" is-unread"}`} key={item.id}>
    <div className="notification-card-main">
     <span className="notification-kind">{item.notification_type==="ticket"?"تیکت":item.notification_type==="task"?"وظیفه":"فروش"}</span>
     <div className="notification-copy"><strong>{item.title}</strong><p>{item.body}</p><time dateTime={item.created_at}>{dateLabel(item.created_at)}</time></div>
    </div>
    <div className="notification-actions">
     <Link className="back-link" href={item.href}>مشاهده</Link>
     {!item.read_at?<form action={markNotificationReadAction}>
      <input type="hidden" name="businessId" value={businessId}/>
      <input type="hidden" name="notificationId" value={item.id}/>
      <button className="notification-read-button" type="submit">علامت‌گذاری به‌عنوان خوانده‌شده</button>
     </form>:<span className="notification-read-label">خوانده‌شده</span>}
    </div>
   </article>)}
  </section>
 </main>;
}
