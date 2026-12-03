"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import Logo from "@/components/layout/Logo";
import Container from "@/components/ui/Container";
import LogoutButton from "@/components/auth/LogoutButton";

const links = [
  { name: "Home", href: "/" },
  { name: "Features", href: "/#features" },
  { name: "About", href: "/#about" },
  { name: "Contact", href: "/contact" },
];

export default function Navbar({
  isAuthenticated = false,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-50 bg-background border-b border-border">
      <Container className="flex h-[72px] items-center justify-between">

        {/* Logo */}
        <Logo />

        {/* Desktop navigation */}
        <nav className="hidden md:flex items-center gap-8">
          {links.map((link) => (
            <Link
              key={link.name}
              href={link.href}
              className={`
                text-sm transition-colors duration-150
                ${
                  pathname === link.href
                    ? "text-foreground"
                    : "text-secondary hover:text-foreground"
                }
              `}
            >
              {link.name}
            </Link>
          ))}
        </nav>

        {/* Desktop authentication links */}
        <div className="hidden md:flex items-center gap-3">

          {isAuthenticated ? (
            <>
              <Link
                href="/dashboard"
                className="
                  rounded-md bg-accent px-4 py-2.5
                  text-sm font-medium text-black
                  hover:bg-accent-hover transition-colors
                "
              >
                Dashboard
              </Link>

              <LogoutButton variant="ghost" />
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="
                  rounded-md bg-surface-elevated
                  px-4 py-2.5 text-sm
                  hover:bg-neutral-800 transition-colors
                "
              >
                Log in
              </Link>

              <Link
                href="/register"
                className="
                  rounded-md bg-accent px-4 py-2.5
                  text-sm font-medium text-black
                  hover:bg-accent-hover transition-colors
                "
              >
                Sign up
              </Link>
            </>
          )}

        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-navigation"
          onClick={() => setMenuOpen(!menuOpen)}
          className="md:hidden p-2 text-foreground"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            {menuOpen ? (
              <path d="M6 6l12 12M18 6L6 18" />
            ) : (
              <path d="M4 6h16M4 12h16M4 18h16" />
            )}
          </svg>
        </button>

      </Container>

      {/* Mobile navigation */}
      {menuOpen && (
        <nav
          id="mobile-navigation"
          className="md:hidden border-t border-border"
        >
          <Container className="flex flex-col gap-5 py-6">

            {links.map((link) => (
              <Link
                key={link.name}
                href={link.href}
                onClick={() => setMenuOpen(false)}
                className="
                  text-sm text-secondary
                  hover:text-foreground
                "
              >
                {link.name}
              </Link>
            ))}

            {/* Mobile authentication links */}
            <div className="flex gap-3 pt-4 border-t border-border">

              {isAuthenticated ? (
                <>
                  <Link
                    href="/dashboard"
                    onClick={() => setMenuOpen(false)}
                    className="
                      flex-1 rounded-md bg-accent
                      text-black py-2.5 text-center
                      text-sm font-medium
                    "
                  >
                    Dashboard
                  </Link>

                  <LogoutButton variant="outline" />
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    onClick={() => setMenuOpen(false)}
                    className="
                      flex-1 rounded-md bg-surface-elevated
                      py-2.5 text-center text-sm
                    "
                  >
                    Log in
                  </Link>

                  <Link
                    href="/register"
                    onClick={() => setMenuOpen(false)}
                    className="
                      flex-1 rounded-md bg-accent
                      text-black py-2.5 text-center
                      text-sm font-medium
                    "
                  >
                    Sign up
                  </Link>
                </>
              )}

            </div>
          </Container>
        </nav>
      )}
    </header>
  );
}