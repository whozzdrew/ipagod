import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function GET(req: Request) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim().toLowerCase() || "";
  if (!q) {
    return NextResponse.json({ leads: [], clients: [], meetings: [], tasks: [] });
  }

  const db = getDb();
  const like = `%${q}%`;

  const leads = db
    .prepare(
      `SELECT id, full_name, company, email, stage FROM leads
       WHERE lower(full_name) LIKE ? OR lower(email) LIKE ? OR lower(COALESCE(company,'')) LIKE ?
       LIMIT 6`
    )
    .all(like, like, like);

  const clients = db
    .prepare(
      `SELECT id, full_name, company, email, contract_value FROM clients
       WHERE lower(full_name) LIKE ? OR lower(email) LIKE ? OR lower(COALESCE(company,'')) LIKE ?
       LIMIT 6`
    )
    .all(like, like, like);

  const meetings = db
    .prepare(
      `SELECT id, title, client_name, start_time, status FROM meetings
       WHERE lower(title) LIKE ? OR lower(client_name) LIKE ? OR lower(client_email) LIKE ?
       LIMIT 6`
    )
    .all(like, like, like);

  const tasks = db
    .prepare(
      `SELECT id, title, priority, status, due_date FROM tasks
       WHERE lower(title) LIKE ?
       LIMIT 6`
    )
    .all(like);

  return NextResponse.json({ leads, clients, meetings, tasks });
}
