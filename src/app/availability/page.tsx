import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { AvailabilityClient } from "@/components/AvailabilityClient";

export default async function AvailabilityPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <AppShell user={user}>
      <AvailabilityClient />
    </AppShell>
  );
}
