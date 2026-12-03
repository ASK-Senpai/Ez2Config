import { Suspense } from "react";

import Navbar from "@/components/layout/Navbar";
import Footer from "@/components/layout/Footer";
import { getSession } from "@/server/auth/session";

async function SessionNavbar() {
  const user = await getSession();

  return <Navbar isAuthenticated={Boolean(user)} />;
}

export default function PublicLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col">

      <Suspense
        fallback={<Navbar isAuthenticated={false} />}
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