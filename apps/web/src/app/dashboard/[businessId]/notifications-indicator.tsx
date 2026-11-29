"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";

export function NotificationsIndicator({ businessId, active }: { businessId: string; active: boolean }) {
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;

    const refresh = async () => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        if (active) setUnread(0);
        return;
      }
      const { count, error } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("business_id", businessId)
        .eq("user_id", auth.user.id)
        .is("read_at", null);
      if (active && !error) setUnread(count ?? 0);

      if (!channel) {
        channel = supabase
          .channel(`notifications-indicator:${businessId}:${auth.user.id}`)
          .on("postgres_changes", {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `business_id=eq.${businessId}`,
          }, () => { void refresh(); })
          .subscribe();
      }
    };

    void refresh();
    return () => {
      active = false;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [businessId]);

  return (
    <Link
      href={`/dashboard/${businessId}/notifications`}
      className={`workspace-navigation-link notification-indicator-link${active ? " is-active" : ""}`}
      aria-label={unread ? `اعلان‌ها، ${unread} خوانده‌نشده` : "اعلان‌ها"}
    >
      اعلان‌ها
      {unread > 0 ? <span className="notification-unread-badge">{unread > 99 ? "۹۹+" : unread.toLocaleString("fa-IR")}</span> : null}
    </Link>
  );
}
