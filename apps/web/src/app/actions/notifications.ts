"use server";
import { revalidatePath } from "next/cache";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function markNotificationReadAction(formData: FormData) {
 const businessId=String(formData.get("businessId")??"");
 const notificationId=String(formData.get("notificationId")??"");
 if(!/^[0-9a-f-]{36}$/i.test(businessId)||!/^[0-9a-f-]{36}$/i.test(notificationId)) return;
 const supabase=await createSupabaseServerClient();
 const {data:auth}=await supabase.auth.getUser();
 if(!auth.user) return;
 await supabase.from("notifications").update({read_at:new Date().toISOString()})
  .eq("id",notificationId).eq("business_id",businessId).is("read_at",null);
 revalidatePath(`/dashboard/${businessId}/notifications`);
}
