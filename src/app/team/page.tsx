import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { TeamClient } from "@/components/TeamClient";

export default async function TeamPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <AppShell user={user}>
      <TeamClient currentUserRole={user.role} />
    </AppShell>
  );
}
