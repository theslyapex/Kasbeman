"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { archiveTaskAction, createTaskAction, updateTaskAction, type TaskActionResult } from "@/app/actions/tasks";

type Task={id:string;business_id:string;branch_id:string|null;title:string;description:string|null;status:string;priority:string;assignee_user_id:string|null;customer_id:string|null;ticket_id:string|null;due_at:string|null;reminder_at:string|null;completed_at:string|null;archived_at:string|null;created_by:string;created_at:string;updated_at:string};
type Branch={id:string;name:string;isPrimary:boolean};
type Member={id:string;roleKey:string};
type Customer={id:string;name:string};
const statusLabels:Record<string,string>={todo:"برای انجام",in_progress:"در حال انجام",done:"تکمیل‌شده",cancelled:"لغوشده"};
const priorityLabels:Record<string,string>={low:"کم",normal:"عادی",high:"زیاد",urgent:"فوری"};
const dateValue=(value:string|null)=>{if(!value)return "";const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
const toIso=(value:FormDataEntryValue|null)=>{const s=String(value??"");return s?new Date(s).toISOString():"";};
const dateLabel=(value:string|null)=>value?new Date(value).toLocaleString("fa-IR",{dateStyle:"medium",timeStyle:"short"}):"بدون موعد";

export function TasksPanel(props:{businessId:string;initialTaskId?:string;tasks:Task[];branches:Branch[];members:Member[];customers:Customer[];globalPermissions:string[];branchPermissions:Record<string,string[]>;userId:string}){
 const router=useRouter();
 const [busy,startTransition]=useTransition();
 const [result,setResult]=useState<TaskActionResult>({});
 const [selectedId,setSelectedId]=useState<string|null>(props.initialTaskId&&props.tasks.some(t=>t.id===props.initialTaskId)?props.initialTaskId:props.tasks[0]?.id??null);
 const [filter,setFilter]=useState("all");
 const [scope,setScope]=useState("all");
 const [view,setView]=useState<"list"|"calendar">("list");
 const [weekStart,setWeekStart]=useState(()=>{const d=new Date();d.setHours(0,0,0,0);d.setDate(d.getDate()-((d.getDay()+6)%7));return d;});
 const [query,setQuery]=useState("");
 const [showCreate,setShowCreate]=useState(false);
 const [newBranch,setNewBranch]=useState(props.branches.find(b=>b.isPrimary)?.id??props.branches[0]?.id??"");
 const [newPriority,setNewPriority]=useState("normal");
 const [newAssignee,setNewAssignee]=useState("");
 const [newDue,setNewDue]=useState("");
 const [newReminder,setNewReminder]=useState("");
 const [editTitle,setEditTitle]=useState("");
 const [editDescription,setEditDescription]=useState("");
 const [editPriority,setEditPriority]=useState("normal");
 const [editDue,setEditDue]=useState("");
 const [editReminder,setEditReminder]=useState("");
 const permissionsFor=(branchId:string|null)=>new Set<string>([...props.globalPermissions,...(branchId?props.branchPermissions[branchId]??[]:[])]);
 const createBranches=props.branches.filter(b=>permissionsFor(b.id).has("tasks.create"));
 const selected=props.tasks.find(t=>t.id===selectedId)??null;
 const selectedPermissions=selected?permissionsFor(selected.branch_id):new Set<string>();
 const visible=useMemo(()=>props.tasks.filter(t=>(filter==="all"||t.status===filter)
  &&(scope==="all"||(scope==="mine"&&t.assignee_user_id===props.userId)||(scope==="created"&&t.created_by===props.userId))
  &&(!query.trim()||[t.title,t.description??""].some(s=>s.toLowerCase().includes(query.trim().toLowerCase())))),[props.tasks,filter,scope,query,props.userId]);
 const weekDays=Array.from({length:7},(_,i)=>{const d=new Date(weekStart);d.setDate(d.getDate()+i);return d;});
 const weekLabel=(d:Date)=>d.toLocaleDateString("fa-IR",{day:"numeric",month:"long"});
 const tasksForDay=(day:Date)=>visible.filter(t=>{if(!t.due_at)return false;const due=new Date(t.due_at);return due.getFullYear()===day.getFullYear()&&due.getMonth()===day.getMonth()&&due.getDate()===day.getDate();});
 const shiftWeek=(amount:number)=>setWeekStart(current=>{const next=new Date(current);next.setDate(next.getDate()+amount*7);return next;});
 const canCreate=createBranches.length>0;
 const effectiveNewBranch=createBranches.some(b=>b.id===newBranch)?newBranch:createBranches[0]?.id??"";
 const canAssignNew=permissionsFor(effectiveNewBranch||null).has("tasks.assign");
 const run=(action:()=>Promise<TaskActionResult>,after?:()=>void)=>startTransition(async()=>{const r=await action();setResult(r);if(r.notice){after?.();router.refresh();}});
 const beginEdit=(t:Task)=>{setEditTitle(t.title);setEditDescription(t.description??"");setEditPriority(t.priority);setEditDue(dateValue(t.due_at));setEditReminder(dateValue(t.reminder_at));};
 const submitCreate=(e:React.FormEvent<HTMLFormElement>)=>{e.preventDefault();const formElement=e.currentTarget;const form=new FormData(formElement);run(()=>createTaskAction({businessId:props.businessId,branchId:String(form.get("branchId")??""),title:String(form.get("title")??""),description:String(form.get("description")??""),priority:newPriority,assigneeUserId:newAssignee,dueAt:toIso(form.get("dueAt")),reminderAt:toIso(form.get("reminderAt")),customerId:String(form.get("customerId")??""),ticketId:String(form.get("ticketId")??"")}),()=>{setShowCreate(false);setNewAssignee("");setNewDue("");setNewReminder("");formElement.reset();});};
 const saveEdit=()=>{if(!selected)return;run(()=>updateTaskAction({businessId:props.businessId,taskId:selected.id,title:editTitle,description:editDescription,priority:editPriority,dueAt:editDue?new Date(editDue).toISOString():"",reminderAt:editReminder?new Date(editReminder).toISOString():""}));};
 return <div className="task-workspace">
  {result.error?<p className="form-message error" role="alert">{result.error}</p>:null}
  {result.notice?<p className="form-message notice" role="status">{result.notice}</p>:null}
  <section className="ticket-toolbar">
   <div><strong>{props.tasks.length.toLocaleString("fa-IR")} وظیفه فعال</strong><span> · پیگیری کارها و موعدها</span></div>
   {canCreate?<button className="form-submit compact-submit" type="button" onClick={()=>setShowCreate(v=>!v)}>+ وظیفه جدید</button>:null}
  </section>
  <section className="task-view-toolbar" aria-label="نمایش وظایف">
   <div className="task-scope-tabs">
    <button type="button" className={scope==="all"?"is-active":""} onClick={()=>setScope("all")}>همه</button>
    <button type="button" className={scope==="mine"?"is-active":""} onClick={()=>setScope("mine")}>مسئولیت من</button>
    <button type="button" className={scope==="created"?"is-active":""} onClick={()=>setScope("created")}>ایجادشده توسط من</button>
   </div>
   <div className="task-view-tabs">
    <button type="button" className={view==="list"?"is-active":""} onClick={()=>setView("list")}>فهرست</button>
    <button type="button" className={view==="calendar"?"is-active":""} onClick={()=>setView("calendar")}>تقویم هفتگی</button>
   </div>
  </section>
  {view==="calendar"?<section className="team-card task-calendar">
   <header className="task-calendar-header">
    <button type="button" onClick={()=>shiftWeek(-1)}>هفته قبل</button>
    <strong>{weekLabel(weekStart)} تا {weekLabel(weekDays[6])}</strong>
    <button type="button" onClick={()=>shiftWeek(1)}>هفته بعد</button>
   </header>
   <div className="task-calendar-grid">
    {weekDays.map(day=><section className="task-calendar-day" key={day.toISOString()}>
     <header><strong>{day.toLocaleDateString("fa-IR",{weekday:"long"})}</strong><small>{weekLabel(day)}</small></header>
     <div className="task-calendar-day-list">
      {tasksForDay(day).map(task=><button type="button" key={task.id} className={"task-calendar-item"+(selected?.id===task.id?" is-selected":"")} onClick={()=>{setSelectedId(task.id);beginEdit(task);setResult({});}}>
       <strong>{task.title}</strong><small>{statusLabels[task.status]??task.status} · {priorityLabels[task.priority]??task.priority}</small>
      </button>)}
      {!tasksForDay(day).length?<span className="task-calendar-empty">بدون وظیفه</span>:null}
     </div>
    </section>)}
   </div>
   <p className="team-muted">وظایف بدون موعد در تقویم نمایش داده نمی‌شوند.</p>
  </section>:null}
  {showCreate&&canCreate?<section className="team-card task-create-card">
   <h2>ثبت وظیفه جدید</h2>
   <form className="team-form" onSubmit={submitCreate}>
    <label className="field"><span>عنوان وظیفه</span><input name="title" required minLength={3} maxLength={200}/></label>
    <label className="field"><span>توضیحات</span><textarea name="description" rows={3} maxLength={5000}/></label>
    <div className="ticket-form-grid">
     <label className="field"><span>شعبه</span><select name="branchId" value={effectiveNewBranch} onChange={e=>{setNewBranch(e.target.value);setNewAssignee("");}} required><option value="">وظیفه عمومی کسب‌وکار</option>{createBranches.map(b=><option key={b.id} value={b.id}>{b.name}{b.isPrimary?" · اصلی":""}</option>)}</select></label>
     <label className="field"><span>اولویت</span><select value={newPriority} onChange={e=>setNewPriority(e.target.value)}><option value="low">کم</option><option value="normal">عادی</option><option value="high">زیاد</option><option value="urgent">فوری</option></select></label>
     {canAssignNew?<label className="field"><span>مسئول</span><select value={newAssignee} onChange={e=>setNewAssignee(e.target.value)}><option value="">بدون مسئول</option>{props.members.map(m=><option key={m.id} value={m.id}>{m.roleKey} · {m.id.slice(0,8)}</option>)}</select></label>:null}
     <label className="field"><span>مشتری مرتبط (اختیاری)</span><select name="customerId" defaultValue=""><option value="">بدون مشتری</option>{props.customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
     <label className="field"><span>موعد انجام</span><input name="dueAt" type="datetime-local" value={newDue} onChange={e=>setNewDue(e.target.value)}/></label>
     <label className="field"><span>زمان یادآوری</span><input name="reminderAt" type="datetime-local" value={newReminder} onChange={e=>setNewReminder(e.target.value)}/></label>
    </div>
    <p className="team-muted">یادآوری در زمان تعیین‌شده به‌صورت اعلان داخل کسبمن ارسال می‌شود.</p>
    <button className="form-submit" disabled={busy} type="submit">{busy?"در حال ثبت...":"ثبت وظیفه"}</button>
   </form>
  </section>:null}
  {view==="list"?<div className="ticket-layout task-layout">
   <section className="team-card ticket-list-card">
    <div className="ticket-list-tools"><input aria-label="جست‌وجوی وظایف" placeholder="جست‌وجو در وظایف..." value={query} onChange={e=>setQuery(e.target.value)}/>
     <select aria-label="فیلتر وضعیت وظایف" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">همه وضعیت‌ها</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
    </div>
    <div className="ticket-list">
     {visible.map(t=><button type="button" key={t.id} className={"ticket-list-item"+(selected?.id===t.id?" selected":"")} onClick={()=>{setSelectedId(t.id);beginEdit(t);setResult({});}}>
      <span className="ticket-item-top"><b>{priorityLabels[t.priority]??t.priority}</b><small>{statusLabels[t.status]??t.status}</small></span>
      <strong>{t.title}</strong>
      <span className="ticket-item-bottom"><small>{t.due_at?dateLabel(t.due_at):"بدون موعد"}</small><small>{t.assignee_user_id===props.userId?"مسئول شما":t.assignee_user_id?"تخصیص‌یافته":"بدون مسئول"}</small></span>
     </button>)}
     {!visible.length?<p className="team-muted ticket-empty">وظیفه‌ای با این مشخصات پیدا نشد.</p>:null}
    </div>
   </section>
   <section className="team-card ticket-detail-card">
    {selected?<>
     <div className="ticket-detail-heading"><div><span className="section-kicker">TASK / {selected.id.slice(0,8)}</span><h2>{selected.title}</h2><p>{props.branches.find(b=>b.id===selected.branch_id)?.name??"کل کسب‌وکار"}</p></div><span className={"ticket-priority priority-"+selected.priority}>{priorityLabels[selected.priority]??selected.priority}</span></div>
     <div className="task-meta-grid"><div><small>وضعیت</small><strong>{statusLabels[selected.status]??selected.status}</strong></div><div><small>موعد</small><strong>{dateLabel(selected.due_at)}</strong></div><div><small>یادآوری</small><strong>{dateLabel(selected.reminder_at)}</strong></div><div><small>مسئول</small><strong>{props.members.find(m=>m.id===selected.assignee_user_id)?.roleKey??(selected.assignee_user_id?"عضو":"تخصیص‌نیافته")}</strong></div></div>
     <p className="ticket-description">{selected.description||"توضیحی ثبت نشده است."}</p>
     {selectedPermissions.has("tasks.update")?<div className="task-edit-form">
      <label className="field"><span>عنوان</span><input value={editTitle} onChange={e=>setEditTitle(e.target.value)} maxLength={200}/></label>
      <label className="field"><span>توضیحات</span><textarea rows={3} value={editDescription} onChange={e=>setEditDescription(e.target.value)} maxLength={5000}/></label>
      <div className="ticket-form-grid"><label className="field"><span>اولویت</span><select value={editPriority} onChange={e=>setEditPriority(e.target.value)}><option value="low">کم</option><option value="normal">عادی</option><option value="high">زیاد</option><option value="urgent">فوری</option></select></label>
       <label className="field"><span>موعد</span><input type="datetime-local" value={editDue} onChange={e=>setEditDue(e.target.value)}/></label>
       <label className="field"><span>یادآوری</span><input type="datetime-local" value={editReminder} onChange={e=>setEditReminder(e.target.value)}/></label></div>
      <button className="form-submit compact-submit" type="button" disabled={busy} onClick={saveEdit}>ذخیره تغییرات</button>
     </div>:null}
     <div className="ticket-actions">
      {selectedPermissions.has("tasks.update")?<select aria-label="تغییر وضعیت وظیفه" value={selected.status} disabled={busy} onChange={e=>run(()=>updateTaskAction({businessId:props.businessId,taskId:selected.id,status:e.target.value}))}>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>:null}
      {selectedPermissions.has("tasks.assign")?<select aria-label="تغییر مسئول وظیفه" value={selected.assignee_user_id??""} disabled={busy} onChange={e=>run(()=>updateTaskAction({businessId:props.businessId,taskId:selected.id,assigneeUserId:e.target.value}))}><option value="">بدون مسئول</option>{props.members.map(m=><option key={m.id} value={m.id}>{m.roleKey} · {m.id.slice(0,8)}</option>)}</select>:null}
      {selectedPermissions.has("tasks.archive")&&selected.status!=="todo"&&selected.status!=="in_progress"?<button type="button" className="text-danger" disabled={busy} onClick={()=>{if(window.confirm("این وظیفه بایگانی شود؟"))run(()=>archiveTaskAction({businessId:props.businessId,taskId:selected.id}));}}>بایگانی</button>:null}
     </div>
     {selected.ticket_id?<p className="team-muted">مرتبط با تیکت: <a href={`/dashboard/${props.businessId}/tickets?ticketId=${selected.ticket_id}`}>مشاهده تیکت</a></p>:null}
    </>:<div className="ticket-empty-detail"><h2>یک وظیفه را انتخاب کنید</h2><p>برای مشاهده جزئیات و مدیریت موعد، یک وظیفه را از فهرست انتخاب کنید.</p></div>}
   </section>
  </div>:null}
 </div>;
}
