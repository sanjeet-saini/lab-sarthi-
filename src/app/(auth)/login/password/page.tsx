import { AuthForm } from "@/components/auth-form";
import { marketingConfig } from "@/lib/marketing-config";
import { signInOptions } from "@/server/auth/sso";
export const dynamic = "force-dynamic";
export default async function Login() {
  return (
    <AuthForm
      password
      options={await signInOptions()}
      contact={marketingConfig.loginContact}
    />
  );
}
