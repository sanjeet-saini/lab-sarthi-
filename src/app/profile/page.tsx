import { redirect } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { ProfileForm } from "@/components/profile-form";
export default async function Profile() {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  return (
    <ProfileForm
      accountCode={ctx.accountCode}
      mustChange={ctx.user.mustChangePassword}
      initial={{ name: ctx.user.name, phone: ctx.user.phone }}
    />
  );
}
