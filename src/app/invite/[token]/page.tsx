import { ProfileForm } from "@/components/profile-form";
export default async function Invitation({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return <ProfileForm token={(await params).token} />;
}
