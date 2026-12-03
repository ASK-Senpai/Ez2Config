import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";

import Logo from "@/components/layout/Logo";
import Container from "@/components/ui/Container";
import { getSession } from "@/server/auth/session";

async function GuestContent({ children }) {
  const user = await getSession();

  if (user) {
    redirect("/dashboard");
  }

  return <>{children}</>;
}

export default function AuthLayout({ children }) {
  return (
    <div className="min-h-screen flex flex-col">

      <header className="border-b border-border">
        <Container className="h-[72px] flex items-center justify-between">
          <Logo />

          <Link
            href="/"
            className="text-sm text-secondary hover:text-foreground transition-colors"
          >
            Back to home
          </Link>
        </Container>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-12">
        <Suspense
          fallback={
            <p className="text-sm text-secondary">
              Loading...
            </p>
          }
        >
          <GuestContent>
            {children}
          </GuestContent>
        </Suspense>
      </main>

    </div>
  );
}