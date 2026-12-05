import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function POST() {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  const db = getDb();
  db.prepare(
    `UPDATE integrations
     SET is_connected = 0, access_token = NULL, refresh_token = NULL, updated_at = datetime('now')
     WHERE provider = 'google_calendar'`
  ).run();

  return NextResponse.json({ ok: true });
}
