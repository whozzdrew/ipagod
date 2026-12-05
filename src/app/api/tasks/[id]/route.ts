import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const body = await req.json();
  const db = getDb();

  const completedAt =
    body.status === "Done" ? new Date().toISOString() : body.status ? null : undefined;

  db.prepare(
    `UPDATE tasks
     SET title = COALESCE(?, title),
         description = COALESCE(?, description),
         due_date = COALESCE(?, due_date),
         priority = COALESCE(?, priority),
         status = COALESCE(?, status),
         assigned_to = COALESCE(?, assigned_to),
         completed_at = CASE WHEN ? = 1 THEN ? ELSE completed_at END
     WHERE id = ?`
  ).run(
    body.title ?? null,
    body.description ?? null,
    body.due_date ?? null,
    body.priority ?? null,
    body.status ?? null,
    body.assigned_to ?? null,
    completedAt !== undefined ? 1 : 0,
    completedAt ?? null,
    id
  );

  const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id);
  return NextResponse.json({ task });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const db = getDb();
  db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
