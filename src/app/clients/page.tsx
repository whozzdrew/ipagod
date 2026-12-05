import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { ClientsClient } from "@/components/ClientsClient";

export default async function ClientsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <AppShell user={user}>
      <ClientsClient />
    </AppShell>
  );
}
