import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { LeadsClient } from "@/components/LeadsClient";

export default async function LeadsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <AppShell user={user}>
      <LeadsClient />
    </AppShell>
  );
}
