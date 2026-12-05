import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const db = getDb();
  const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(id);
  if (!client) {
    return NextResponse.json({ error: "Client not found" }, { status: 404 });
  }

  const projects = db
    .prepare("SELECT * FROM projects WHERE client_id = ? ORDER BY created_at DESC")
    .all(id);
  const meetings = db
    .prepare(
      "SELECT * FROM meetings WHERE client_id = ? ORDER BY start_time DESC"
    )
    .all(id);
  const notes = db
    .prepare(
      `SELECT n.*, u.name as author_name FROM notes n
       LEFT JOIN users u ON n.author_id = u.id
       WHERE n.client_id = ? ORDER BY n.created_at DESC`
    )
    .all(id);

  return NextResponse.json({ client, projects, meetings, notes });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const body = await req.json();
  const db = getDb();

  if (body.note && String(body.note).trim()) {
    db.prepare(
      "INSERT INTO notes (id, client_id, author_id, content) VALUES (?, ?, ?, ?)"
    ).run(crypto.randomUUID(), id, auth.user.id, String(body.note).trim());
  }

  db.prepare(
    `UPDATE clients
     SET contract_value = COALESCE(?, contract_value),
         payment_status = COALESCE(?, payment_status),
         notes = COALESCE(?, notes),
         company = COALESCE(?, company),
         phone = COALESCE(?, phone)
     WHERE id = ?`
  ).run(
    body.contract_value !== undefined ? Number(body.contract_value) : null,
    body.payment_status ?? null,
    body.notes ?? null,
    body.company ?? null,
    body.phone ?? null,
    id
  );

  const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(id);
  return NextResponse.json({ client });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const db = getDb();
  db.prepare("DELETE FROM clients WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
