import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

export async function GET() {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const db = getDb();
  const meetingTypes = db
    .prepare("SELECT * FROM meeting_types ORDER BY sort_order ASC, name ASC")
    .all();
  const questions = db
    .prepare("SELECT * FROM booking_questions ORDER BY sort_order ASC")
    .all();

  return NextResponse.json({ meetingTypes, questions });
}

export async function POST(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  const body = await req.json();
  const db = getDb();

  if (body.kind === "question") {
    const id = crypto.randomUUID();
    const label = String(body.label || "").trim();
    if (!label) {
      return NextResponse.json({ error: "Question label is required" }, { status: 400 });
    }
    const fieldKey =
      body.field_key ||
      label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_|_$/g, "");
    db.prepare(
      `INSERT INTO booking_questions (id, meeting_type_id, label, field_key, field_type, options_json, is_required, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      body.meeting_type_id || null,
      label,
      fieldKey,
      body.field_type || "text",
      body.options ? JSON.stringify(body.options) : null,
      body.is_required ? 1 : 0,
      Number(body.sort_order || 10)
    );
    const question = db
      .prepare("SELECT * FROM booking_questions WHERE id = ?")
      .get(id);
    return NextResponse.json({ question }, { status: 201 });
  }

  const name = String(body.name || "").trim();
  if (!name) {
    return NextResponse.json({ error: "Meeting type name is required" }, { status: 400 });
  }
  const slug =
    body.slug ||
    `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${crypto.randomBytes(2).toString("hex")}`;

  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO meeting_types (
      id, slug, name, description, duration_minutes, buffer_before_minutes,
      buffer_after_minutes, location_type, location_value, color, is_active, sort_order
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
  ).run(
    id,
    slug,
    name,
    body.description || "",
    Number(body.duration_minutes || 30),
    Number(body.buffer_before_minutes || 0),
    Number(body.buffer_after_minutes || 10),
    body.location_type || "google_meet",
    body.location_value || "",
    body.color || "#2563EB",
    Number(body.sort_order || 10)
  );

  const meetingType = db.prepare("SELECT * FROM meeting_types WHERE id = ?").get(id);
  return NextResponse.json({ meetingType }, { status: 201 });
}

export async function PATCH(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  const body = await req.json();
  if (!body.id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  const db = getDb();
  db.prepare(
    `UPDATE meeting_types
     SET name = COALESCE(?, name),
         description = COALESCE(?, description),
         duration_minutes = COALESCE(?, duration_minutes),
         buffer_before_minutes = COALESCE(?, buffer_before_minutes),
         buffer_after_minutes = COALESCE(?, buffer_after_minutes),
         location_type = COALESCE(?, location_type),
         location_value = COALESCE(?, location_value),
         color = COALESCE(?, color),
         is_active = COALESCE(?, is_active)
     WHERE id = ?`
  ).run(
    body.name ?? null,
    body.description ?? null,
    body.duration_minutes !== undefined ? Number(body.duration_minutes) : null,
    body.buffer_before_minutes !== undefined ? Number(body.buffer_before_minutes) : null,
    body.buffer_after_minutes !== undefined ? Number(body.buffer_after_minutes) : null,
    body.location_type ?? null,
    body.location_value ?? null,
    body.color ?? null,
    body.is_active !== undefined ? (body.is_active ? 1 : 0) : null,
    body.id
  );

  const meetingType = db
    .prepare("SELECT * FROM meeting_types WHERE id = ?")
    .get(body.id);
  return NextResponse.json({ meetingType });
}

export async function DELETE(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const kind = searchParams.get("kind");
  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  const db = getDb();
  if (kind === "question") {
    db.prepare("DELETE FROM booking_questions WHERE id = ?").run(id);
  } else {
    db.prepare("DELETE FROM meeting_types WHERE id = ?").run(id);
  }
  return NextResponse.json({ ok: true });
}
