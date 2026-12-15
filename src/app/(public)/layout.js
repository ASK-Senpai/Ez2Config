import { Suspense } from "react";

import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { business } from "@/lib/config/business";
import { getSession } from "@/server/auth/session";

async function SessionNavbar() {
  const user = await getSession();

  return <Navbar brandName={business.name} isAuthenticated={Boolean(user)} />;
}

export default function PublicLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col">

      <Suspense
        fallback={<Navbar brandName={business.name} />}
      >
        <SessionNavbar />
      </Suspense>

      <main className="flex-1">
        {children}
      </main>

      <Footer />
    </div>
  );
}