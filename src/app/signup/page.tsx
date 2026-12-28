import { AppLink } from "@/components/app-link";
import { BackToWebsite, LoginPanel } from "@/components/login-panel";
import { SignupForm } from "@/components/signup-form";
import { Brand } from "@/components/ui";
import { marketingConfig } from "@/lib/marketing-config";
import { signInOptions } from "@/server/auth/sso";
export const metadata = {
  title: "Start your seven-day free trial | Lab Sarthi",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";
export default async function SignupPage() {
  const { captchaSiteKey } = await signInOptions();
  const contact = marketingConfig.loginContact;
  return (
    <main className="login-page register-page">
      <LoginPanel contact={contact} />
      <div className="login-side">
        <BackToWebsite website={contact.website} />
        <section className="login-card register-card">
          <Brand />
          <h1>Start your seven-day free trial</h1>
          <p className="login-alt login-new">
            Already registered? <AppLink href="/login">Log in</AppLink>
          </p>
          <SignupForm captchaSiteKey={captchaSiteKey} />
        </section>
      </div>
    </main>
  );
}
