"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import {
  UserRound,
  ChevronDown,
  Settings,
} from "lucide-react";

import LogoutButton from "@/components/auth/LogoutButton";

export default function ProfileDropdown({ user }) {
  const [open, setOpen] = useState(false);

  const dropdownRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    function handleOutsideClick(event) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    function handleFocusOut(event) {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener(
      "pointerdown",
      handleOutsideClick
    );

    document.addEventListener(
      "keydown",
      handleKeyDown
    );

    document.addEventListener(
      "focusin",
      handleFocusOut
    );

    return () => {
      document.removeEventListener(
        "pointerdown",
        handleOutsideClick
      );

      document.removeEventListener(
        "keydown",
        handleKeyDown
      );

      document.removeEventListener(
        "focusin",
        handleFocusOut
      );
    };
  }, [open]);

  return (
    <div ref={dropdownRef} className="relative">

      <button
        ref={triggerRef}
        type="button"
        aria-label="Account options"
        aria-expanded={open}
        aria-controls={open ? "profile-dropdown" : undefined}
        onClick={() => setOpen((current) => !current)}
        className="flex items-center gap-3 rounded-md p-2 transition-colors hover:bg-surface-elevated focus-visible:outline-2 focus-visible:outline-accent"
      >
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-surface-elevated">
          <UserRound
            size={18}
            className="text-secondary"
          />
        </div>

        <div className="hidden max-w-40 text-left sm:block">
          <p className="truncate text-sm font-medium">
            {user.name}
          </p>

          <p className="truncate text-xs text-muted">
            {user.email}
          </p>
        </div>

        <ChevronDown
          size={16}
          className="text-muted"
        />
      </button>

      {open && (
        <div
          id="profile-dropdown"
          className="absolute right-0 top-full z-50 mt-2 w-60 rounded-lg border border-border bg-surface"
        >
          <div className="border-b border-border p-4">
            <p className="truncate text-sm font-medium">
              {user.name}
            </p>

            <p className="mt-1 truncate text-xs text-muted">
              {user.email}
            </p>
          </div>

          <div className="p-2">
            <Link
              href="/settings"
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-secondary hover:bg-surface-elevated hover:text-foreground"
            >
              <Settings size={16} />

              Account settings
            </Link>
          </div>

          <div className="border-t border-border p-3">
            <LogoutButton />
          </div>

        </div>
      )}

    </div>
  );
}
