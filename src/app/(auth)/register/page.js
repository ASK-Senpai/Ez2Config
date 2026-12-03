import AuthForm from "@/components/auth/AuthForm";

export const metadata = {
  title: "Create account | EZConfig",
};

export default function RegisterPage() {
  return <AuthForm mode="register" />;
}