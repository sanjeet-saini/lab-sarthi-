import { AuthForm } from "@/components/auth-form";
import { marketingConfig } from "@/lib/marketing-config";
import { signInOptions } from "@/server/auth/sso";
import { ssoNotice } from "@/lib/sso-notice";
export const dynamic = "force-dynamic";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ sso?: string | string[] }>;
}) {
  const { sso } = await searchParams;
  return (
    <AuthForm
      options={await signInOptions()}
      contact={marketingConfig.loginContact}
      notice={ssoNotice(sso)}
    />
  );
}
