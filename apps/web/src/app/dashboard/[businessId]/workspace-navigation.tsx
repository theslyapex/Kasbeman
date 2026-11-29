"use client";

import Link from "next/link";
import { NotificationsIndicator } from "./notifications-indicator";

type WorkspaceNavigationProps = {
  businessId: string;
  active: "overview" | "customers" | "tickets" | "members" | "products" | "inventory" | "sales" | "reports" | "settings" | "search" | "notifications" | "tasks" | "purchasing" | "accounting" | "tax-center";
};

const items = [
  { key: "overview", label: "نمای کلی", suffix: "" },
  { key: "customers", label: "مشتریان", suffix: "/customers" },
  { key: "tickets", label: "تیکت‌ها", suffix: "/tickets" },
  { key: "tasks", label: "وظایف و یادآورها", suffix: "/tasks" },
  { key: "members", label: "اعضا و دسترسی", suffix: "/members" },
  { key: "products", label: "کالاها و خدمات", suffix: "/products" },
  { key: "inventory", label: "انبار و موجودی", suffix: "/inventory" },
  { key: "sales", label: "فروش و فاکتورها", suffix: "/sales" },
  { key: "purchasing", label: "تأمین‌کنندگان و خرید", suffix: "/purchasing" },
  { key: "accounting", label: "حسابداری", suffix: "/accounting" },
  { key: "tax-center", label: "مرکز قوانین مالیاتی", suffix: "/tax-center" },
  { key: "reports", label: "گزارش‌ها", suffix: "/reports" },
  { key: "settings", label: "تنظیمات کسب‌وکار", suffix: "/settings" },
  { key: "search", label: "جست‌وجوی سراسری", suffix: "/search" },
  { key: "notifications", label: "اعلان‌ها", suffix: "/notifications" },
] as const;

export function WorkspaceNavigation({ businessId, active }: WorkspaceNavigationProps) {
  return (
    <nav className="workspace-navigation" aria-label="ناوبری فضای کاری">
      {items.filter((item) => item.key !== "notifications").map((item) => (
        <Link
          key={item.key}
          href={`/dashboard/${businessId}${item.suffix}`}
          className={`workspace-navigation-link${active === item.key ? " is-active" : ""}`}
          aria-current={active === item.key ? "page" : undefined}
        >
          {item.label}
        </Link>
      ))}
      <NotificationsIndicator businessId={businessId} active={active === "notifications"} />
    </nav>
  );
}
