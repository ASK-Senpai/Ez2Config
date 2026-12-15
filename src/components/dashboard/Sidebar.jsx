"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  LayoutDashboard,
  Cpu,
  Layers,
  Database,
  GitCompare,
  FileText,
  Settings,
  PanelLeft,
  House,
  Lock,
} from "lucide-react";

import LogoutButton from "@/components/auth/LogoutButton";

const navigation = [
  {
    name: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    available: true,
  },
  {
    name: "PC Builder",
    href: "/builder",
    icon: Cpu,
    available: true,
  },
  {
    name: "My builds",
    href: "/builds",
    icon: Layers,
    available: true,
  },
  {
    name: "Components",
    href: "/components",
    icon: Database,
    available: true,
  },
  {
    name: "Compare",
    href: "/compare",
    icon: GitCompare,
    available: true,
  },
  {
    name: "My Reports",
    href: "/reports",
    icon: FileText,
    available: true,
  },
];

export default function Sidebar({
  collapsed,
  onToggle,
  onNavigate,
}) {
  const pathname = usePathname();

  function renderLink(item) {
    const Icon = item.icon;

    const active =
      pathname === item.href ||
      pathname.startsWith(`${item.href}/`);

    const styles = `
      flex items-center gap-3 min-h-11 px-3
      rounded-md text-sm transition-colors duration-150
      ${collapsed ? "justify-center" : ""}
    `;

    if (!item.available) {
      return (
        <div
          key={item.href}
          aria-disabled="true"
          title={`${item.name} — Coming soon`}
          className={`${styles} text-muted cursor-not-allowed`}
        >
          <Icon size={19} strokeWidth={1.7} />

          {!collapsed && (
            <>
              <span className="flex-1">{item.name}</span>
              <Lock size={12} />
            </>
          )}
        </div>
      );
    }

    return (
      <Link
        key={item.href}
        href={item.href}
        title={item.name}
        aria-current={active ? "page" : undefined}
        onClick={onNavigate}
        className={`
          ${styles}
          ${
            active
              ? "bg-surface-elevated text-accent"
              : "text-secondary hover:bg-surface-elevated hover:text-foreground"
          }
        `}
      >
        <Icon size={19} strokeWidth={1.7} />

        {!collapsed && <span>{item.name}</span>}
      </Link>
    );
  }

  return (
    <aside
      className={`
        flex h-full shrink-0 flex-col
        bg-surface border-r border-border
        transition-[width] duration-150
        motion-reduce:transition-none
        ${collapsed ? "w-[72px]" : "w-60"}
      `}
    >
      {/* Branding */}
      <div className="h-16 flex items-center gap-3 px-4 border-b border-border">

        {!collapsed && (
          <Link
            href="/dashboard"
            className="flex flex-1 items-center gap-2"
            onClick={onNavigate}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.ico"
              alt=""
              width={26}
              height={26}
            />

            <span className="font-semibold tracking-tight">
              EZConfig
            </span>
          </Link>
        )}

        <button
          type="button"
          onClick={onToggle}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="p-2 text-secondary hover:text-foreground"
        >
          <PanelLeft size={19} strokeWidth={1.7} />
        </button>
      </div>

      {/* Main navigation */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">

        {!collapsed && (
          <p className="px-3 pt-3 pb-2 text-xs text-muted">
            Workspace
          </p>
        )}

        {navigation.map(renderLink)}

      </nav>

      {/* Bottom navigation */}
      <div className="p-3 space-y-1 border-t border-border">

        {renderLink({
          name: "Settings",
          href: "/settings",
          icon: Settings,
          available: true,
        })}

        {renderLink({
          name: "Back to home",
          href: "/",
          icon: House,
          available: true,
        })}

        {!collapsed && (
          <div className="pt-2">
            <LogoutButton
              variant="ghost"
              className="w-full justify-start"
            />
          </div>
        )}

      </div>
    </aside>
  );
}
