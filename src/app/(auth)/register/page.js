import { Suspense } from "react";

import AuthForm from "@/components/auth/AuthForm";

export const metadata = {
  title: "Create account | EZConfig",
};

async function RegisterForm({ searchParams }) {
  const { next } = await searchParams;
  return <AuthForm mode="register" next={next === "upgrade" || next === "billing" || next === "compare" ? next : undefined} />;
}

export default function RegisterPage({ searchParams }) {
  return (
    <Suspense fallback={<p className="text-sm text-secondary">Loading...</p>}>
      <RegisterForm searchParams={searchParams} />
    </Suspense>
  );
}
