import { Suspense } from "react";

import AuthForm from "@/components/auth/AuthForm";

export const metadata = {
  title: "Log in | EZConfig",
};

async function LoginForm({ searchParams }) {
  const { next } = await searchParams;
  return <AuthForm mode="login" next={next === "upgrade" || next === "billing" || next === "compare" ? next : undefined} />;
}

export default function LoginPage({ searchParams }) {
  return (
    <Suspense fallback={<p className="text-sm text-secondary">Loading...</p>}>
      <LoginForm searchParams={searchParams} />
    </Suspense>
  );
}
