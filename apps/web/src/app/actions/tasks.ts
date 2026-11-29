"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type TaskActionResult = { error?: string; notice?: string };
const uuid=z.string().uuid();
const dateValue=z.union([z.string().datetime({offset:true}),z.literal("")]).optional();
const createSchema=z.object({
 businessId:uuid,
 branchId:z.union([uuid,z.literal("")]).optional(),
 title:z.string().trim().min(3).max(200),
 description:z.string().trim().max(5000).optional(),
 priority:z.enum(["low","normal","high","urgent"]),
 assigneeUserId:z.union([uuid,z.literal("")]).optional(),
 customerId:z.union([uuid,z.literal("")]).optional(),
 ticketId:z.union([uuid,z.literal("")]).optional(),
 dueAt:dateValue,
 reminderAt:dateValue,
}).refine(v=>!v.reminderAt||!v.dueAt||v.reminderAt===""||v.dueAt===""||new Date(v.reminderAt).getTime()<=new Date(v.dueAt).getTime(),{
 message:"زمان یادآوری باید قبل از موعد وظیفه باشد.",path:["reminderAt"]
});
const updateSchema=z.object({
 businessId:uuid,taskId:uuid,
 title:z.string().trim().min(3).max(200).optional(),
 description:z.string().trim().max(5000).optional(),
 priority:z.enum(["low","normal","high","urgent"]).optional(),
 status:z.enum(["todo","in_progress","done","cancelled"]).optional(),
 assigneeUserId:z.union([uuid,z.literal(""),z.null()]).optional(),
 customerId:z.union([uuid,z.literal(""),z.null()]).optional(),
 ticketId:z.union([uuid,z.literal(""),z.null()]).optional(),
 dueAt:dateValue,reminderAt:dateValue,
});
const archiveSchema=z.object({businessId:uuid,taskId:uuid});
async function authenticatedClient(){
 const supabase=await createSupabaseServerClient();
 const {data,error}=await supabase.auth.getUser();
 if(error||!data.user)return {supabase:null,user:null};
 return {supabase,user:data.user};
}
function refresh(businessId:string){
 revalidatePath(`/dashboard/${businessId}/tasks`);
 revalidatePath(`/dashboard/${businessId}/notifications`);
}
export async function createTaskAction(input:unknown):Promise<TaskActionResult>{
 const parsed=createSchema.safeParse(input);
 if(!parsed.success)return {error:"اطلاعات وظیفه معتبر نیست؛ عنوان و زمان‌بندی را بررسی کنید."};
 const {supabase,user}=await authenticatedClient();
 if(!supabase||!user)return {error:"برای ادامه وارد حساب شوید."};
 const v=parsed.data;
 const {error}=await supabase.from("tasks").insert({
  business_id:v.businessId,branch_id:v.branchId||null,title:v.title,
  description:v.description||null,priority:v.priority,
  assignee_user_id:v.assigneeUserId||null,customer_id:v.customerId||null,
  ticket_id:v.ticketId||null,due_at:v.dueAt||null,reminder_at:v.reminderAt||null,
  created_by:user.id,
 });
 if(error)return {error:"ثبت وظیفه انجام نشد؛ مجوزها، شعبه و زمان یادآوری را بررسی کنید."};
 refresh(v.businessId);return {notice:"وظیفه با موفقیت ثبت شد."};
}
export async function updateTaskAction(input:unknown):Promise<TaskActionResult>{
 const parsed=updateSchema.safeParse(input);
 if(!parsed.success)return {error:"اطلاعات ویرایش وظیفه معتبر نیست."};
 const {supabase,user}=await authenticatedClient();
 if(!supabase||!user)return {error:"برای ادامه وارد حساب شوید."};
 const v=parsed.data;
 const patch={
  ...(v.title!==undefined?{title:v.title}:{}),
  ...(v.description!==undefined?{description:v.description||null}:{}),
  ...(v.priority!==undefined?{priority:v.priority}:{}),
  ...(v.status!==undefined?{status:v.status}:{}),
  ...(v.assigneeUserId!==undefined?{assignee_user_id:v.assigneeUserId||null}:{}),
  ...(v.customerId!==undefined?{customer_id:v.customerId||null}:{}),
  ...(v.ticketId!==undefined?{ticket_id:v.ticketId||null}:{}),
  ...(v.dueAt!==undefined?{due_at:v.dueAt||null}:{}),
  ...(v.reminderAt!==undefined?{reminder_at:v.reminderAt||null}:{}),
 };
 if(Object.keys(patch).length===0)return {error:"تغییری برای ذخیره وجود ندارد."};
 const {data,error}=await supabase.from("tasks").update(patch)
  .eq("business_id",v.businessId).eq("id",v.taskId).is("archived_at",null).select("id").maybeSingle();
 if(error||!data)return {error:"ویرایش انجام نشد؛ مجوز عملیات و وضعیت وظیفه را بررسی کنید."};
 refresh(v.businessId);return {notice:"وظیفه به‌روزرسانی شد."};
}
export async function archiveTaskAction(input:unknown):Promise<TaskActionResult>{
 const parsed=archiveSchema.safeParse(input);
 if(!parsed.success)return {error:"درخواست بایگانی معتبر نیست."};
 const {supabase,user}=await authenticatedClient();
 if(!supabase||!user)return {error:"برای ادامه وارد حساب شوید."};
 const {data,error}=await supabase.from("tasks").update({archived_at:new Date().toISOString()})
  .eq("business_id",parsed.data.businessId).eq("id",parsed.data.taskId)
  .is("archived_at",null).select("id").maybeSingle();
 if(error||!data)return {error:"بایگانی انجام نشد؛ مجوز لازم را بررسی کنید."};
 refresh(parsed.data.businessId);return {notice:"وظیفه بایگانی شد."};
}
