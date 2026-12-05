import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";
import { TranslationsClient } from "@/components/TranslationsClient";

export default async function TranslationsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  return (
    <AppShell user={user}>
      <TranslationsClient />
    </AppShell>
  );
}
