import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export async function POST(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales", "Developer"]);
  if ("error" in auth) return auth.error;

  const body = await req.json();
  if (!body.client_id || !body.name?.trim()) {
    return NextResponse.json(
      { error: "client_id and project name are required" },
      { status: 400 }
    );
  }

  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO projects (id, client_id, name, description, status, budget, start_date, target_end_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    body.client_id,
    body.name.trim(),
    body.description || null,
    body.status || "Discovery",
    body.budget ? Number(body.budget) : null,
    body.start_date || null,
    body.target_end_date || null
  );

  logActivity({
    entityType: "project",
    entityId: id,
    actorId: auth.user.id,
    action: "project_created",
    summary: `Created project "${body.name.trim()}"`,
  });

  const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(id);
  return NextResponse.json({ project }, { status: 201 });
}

export async function PATCH(req: Request) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const body = await req.json();
  if (!body.id) {
    return NextResponse.json({ error: "Project id required" }, { status: 400 });
  }

  const db = getDb();
  db.prepare(
    `UPDATE projects
     SET name = COALESCE(?, name),
         description = COALESCE(?, description),
         status = COALESCE(?, status),
         budget = COALESCE(?, budget),
         target_end_date = COALESCE(?, target_end_date),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    body.name ?? null,
    body.description ?? null,
    body.status ?? null,
    body.budget !== undefined ? Number(body.budget) : null,
    body.target_end_date ?? null,
    body.id
  );

  const project = db.prepare("SELECT * FROM projects WHERE id = ?").get(body.id);
  return NextResponse.json({ project });
}

export async function DELETE(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Project id required" }, { status: 400 });
  }
  const db = getDb();
  db.prepare("DELETE FROM projects WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
