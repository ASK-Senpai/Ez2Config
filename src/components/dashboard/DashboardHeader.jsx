"use client";

import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";

import ProfileDropdown from "./ProfileDropdown";

const pageTitles = {
  "/dashboard": "Dashboard",
  "/builder": "PC Builder",
  "/builds": "My builds",
  "/components": "Components",
  "/compare": "Compare",
  "/reports": "My Reports",
  "/settings": "Settings",
};

export default function DashboardHeader({
  user,
  onOpenMenu,
}) {
  const pathname = usePathname();

  const title = pageTitles[pathname] || "EZConfig";

  return (
    <header className="relative z-30 flex h-16 shrink-0 items-center justify-between border-b border-border bg-surface px-4 md:px-8">

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open sidebar"
          className="rounded-md p-2 text-secondary hover:bg-surface-elevated md:hidden"
        >
          <Menu size={22} />
        </button>

        <h2 className="text-sm font-medium md:text-base">
          {title}
        </h2>
      </div>

      <ProfileDropdown user={user} />

    </header>
  );
}
