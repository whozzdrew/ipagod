import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { MeetingsClient } from "@/components/MeetingsClient";

export default async function MeetingsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <AppShell user={user}>
      <MeetingsClient />
    </AppShell>
  );
}
