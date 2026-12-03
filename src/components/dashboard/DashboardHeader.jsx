"use client";

import { usePathname } from "next/navigation";
import { Menu, UserRound } from "lucide-react";

const pageTitles = {
  "/dashboard": "Dashboard",
  "/builder": "PC Builder",
  "/builds": "My builds",
  "/components": "Components",
  "/compare": "Compare",
  "/settings": "Settings",
};

export default function DashboardHeader({
  user,
  onOpenMenu,
}) {
  const pathname = usePathname();

  const title = pageTitles[pathname] || "EZConfig";

  return (
    <header className="
      sticky top-0 z-30
      h-16 shrink-0
      flex items-center justify-between
      px-4 md:px-8
      bg-background border-b border-border
    ">

      <div className="flex items-center gap-3">

        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open navigation"
          className="md:hidden p-2 text-secondary"
        >
          <Menu size={22} strokeWidth={1.7} />
        </button>

        <h1 className="text-sm font-medium">
          {title}
        </h1>

      </div>

      <div className="flex items-center gap-3">

        <div className="hidden sm:block text-right">
          <p className="text-sm font-medium">
            {user.name || "User"}
          </p>

          <p className="text-xs text-muted">
            {user.email}
          </p>
        </div>

        <div className="
          w-9 h-9 rounded-full
          bg-surface-elevated border border-border
          flex items-center justify-center
        ">
          <UserRound
            size={18}
            strokeWidth={1.7}
            className="text-secondary"
          />
        </div>

      </div>

    </header>
  );
}