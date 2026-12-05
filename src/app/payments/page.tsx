import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { PaymentsClient } from "@/components/PaymentsClient";

export default async function PaymentsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <AppShell user={user}>
      <PaymentsClient />
    </AppShell>
  );
}
