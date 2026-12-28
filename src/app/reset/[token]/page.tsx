import { ProfileForm } from "@/components/profile-form";
export default async function Reset({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <ProfileForm token={(await params).token} reset />;
}
