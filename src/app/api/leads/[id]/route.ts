import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { LEAD_STAGES } from "@/lib/types";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const db = getDb();

  const lead = db
    .prepare(
      `SELECT l.*, u.name as assignee_name
       FROM leads l
       LEFT JOIN users u ON l.assigned_to = u.id
       WHERE l.id = ?`
    )
    .get(id);

  if (!lead) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  const meetings = db
    .prepare(
      `SELECT m.*, mt.name as meeting_type_name
       FROM meetings m
       LEFT JOIN meeting_types mt ON m.meeting_type_id = mt.id
       WHERE m.lead_id = ?
       ORDER BY m.start_time DESC`
    )
    .all(id);

  const notes = db
    .prepare(
      `SELECT n.*, u.name as author_name
       FROM notes n
       LEFT JOIN users u ON n.author_id = u.id
       WHERE n.lead_id = ?
       ORDER BY n.created_at DESC`
    )
    .all(id);

  const activities = db
    .prepare(
      `SELECT a.*, u.name as actor_name
       FROM activities a
       LEFT JOIN users u ON a.actor_id = u.id
       WHERE a.entity_type = 'lead' AND a.entity_id = ?
       ORDER BY a.created_at DESC`
    )
    .all(id);

  const tasks = db
    .prepare("SELECT * FROM tasks WHERE lead_id = ? ORDER BY created_at DESC")
    .all(id);

  const client = db
    .prepare("SELECT id, company, contract_value FROM clients WHERE lead_id = ?")
    .get(id);

  return NextResponse.json({ lead, meetings, notes, activities, tasks, client });
}

const patchLeadSchema = z.object({
  full_name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  phone: z.string().nullable().optional(),
  company: z.string().nullable().optional(),
  website: z.string().nullable().optional(),
  industry: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  estimated_budget: z.union([z.number(), z.string(), z.null()]).optional(),
  project_type: z.string().nullable().optional(),
  project_requirements: z.string().nullable().optional(),
  preferred_communication: z.string().nullable().optional(),
  stage: z.enum(LEAD_STAGES).optional(),
  tags: z.array(z.string()).optional(),
  assigned_to: z.string().nullable().optional(),
  last_contact_at: z.string().nullable().optional(),
  next_follow_up_at: z.string().nullable().optional(),
  custom_fields: z.record(z.string(), z.string()).optional(),
  note: z.string().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const body = await req.json();
  const parsed = patchLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid update payload" }, { status: 400 });
  }

  const db = getDb();
  const existing = db.prepare("SELECT * FROM leads WHERE id = ?").get(id) as
    | { id: string; full_name: string; stage: string }
    | undefined;
  if (!existing) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  const d = parsed.data;
  if (d.note && d.note.trim()) {
    db.prepare(
      "INSERT INTO notes (id, lead_id, author_id, content) VALUES (?, ?, ?, ?)"
    ).run(crypto.randomUUID(), id, auth.user.id, d.note.trim());

    logActivity({
      entityType: "lead",
      entityId: id,
      actorId: auth.user.id,
      action: "note_added",
      summary: `Added note to ${existing.full_name}`,
    });
  }

  const updates: string[] = [];
  const values: unknown[] = [];

  const scalarFields: Array<[string, unknown]> = [
    ["full_name", d.full_name],
    ["email", d.email],
    ["phone", d.phone],
    ["company", d.company],
    ["website", d.website],
    ["industry", d.industry],
    ["source", d.source],
    ["project_type", d.project_type],
    ["project_requirements", d.project_requirements],
    ["preferred_communication", d.preferred_communication],
    ["stage", d.stage],
    ["assigned_to", d.assigned_to],
    ["last_contact_at", d.last_contact_at],
    ["next_follow_up_at", d.next_follow_up_at],
  ];

  for (const [col, val] of scalarFields) {
    if (val !== undefined) {
      updates.push(`${col} = ?`);
      values.push(val);
    }
  }

  if (d.estimated_budget !== undefined) {
    const num =
      d.estimated_budget === null || d.estimated_budget === ""
        ? null
        : Number(String(d.estimated_budget).replace(/[^0-9.]/g, "")) || null;
    updates.push("estimated_budget = ?");
    values.push(num);
  }
  if (d.tags !== undefined) {
    updates.push("tags_json = ?");
    values.push(JSON.stringify(d.tags));
  }
  if (d.custom_fields !== undefined) {
    updates.push("custom_fields_json = ?");
    values.push(JSON.stringify(d.custom_fields));
  }

  if (updates.length > 0) {
    updates.push("updated_at = datetime('now')");
    values.push(id);
    db.prepare(`UPDATE leads SET ${updates.join(", ")} WHERE id = ?`).run(...values);
  }

  if (d.stage && d.stage !== existing.stage) {
    logActivity({
      entityType: "lead",
      entityId: id,
      actorId: auth.user.id,
      action: "stage_changed",
      summary: `Moved ${existing.full_name} from ${existing.stage} to ${d.stage}`,
    });
  }

  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(id);
  return NextResponse.json({ lead });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const db = getDb();
  db.prepare("DELETE FROM leads WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
