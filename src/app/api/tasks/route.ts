import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { TASK_PRIORITIES, TASK_STATUSES } from "@/lib/types";

export async function GET() {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const db = getDb();
  const tasks = db
    .prepare(
      `SELECT t.*, u.name as assignee_name, l.full_name as lead_name, c.company as client_company
       FROM tasks t
       LEFT JOIN users u ON t.assigned_to = u.id
       LEFT JOIN leads l ON t.lead_id = l.id
       LEFT JOIN clients c ON t.client_id = c.id
       ORDER BY CASE WHEN t.status = 'Done' THEN 1 ELSE 0 END, COALESCE(t.due_date, '9999-12-31') ASC`
    )
    .all();

  // Smart Reminders derived from real DB records
  const unresponsiveLeads = db
    .prepare(
      `SELECT id, full_name, company, stage, created_at FROM leads
       WHERE stage IN ('New Lead', 'Contacted')
       AND (last_contact_at IS NULL OR last_contact_at < datetime('now', '-2 days'))
       LIMIT 5`
    )
    .all();

  const proposalsNeedingFollowUp = db
    .prepare(
      `SELECT id, full_name, company, estimated_budget, updated_at FROM leads
       WHERE stage IN ('Proposal Sent', 'Negotiation')
       LIMIT 5`
    )
    .all();

  const meetingsNeedingPrep = db
    .prepare(
      `SELECT id, title, client_name, start_time FROM meetings
       WHERE status IN ('scheduled', 'rescheduled')
       AND start_time >= datetime('now')
       AND start_time <= datetime('now', '+2 days')
       ORDER BY start_time ASC
       LIMIT 5`
    )
    .all();

  return NextResponse.json({
    tasks,
    reminders: {
      unresponsiveLeads,
      proposalsNeedingFollowUp,
      meetingsNeedingPrep,
    },
  });
}

const createTaskSchema = z.object({
  title: z.string().min(2),
  description: z.string().optional().default(""),
  due_date: z.string().nullable().optional(),
  priority: z.enum(TASK_PRIORITIES).default("Medium"),
  status: z.enum(TASK_STATUSES).default("Todo"),
  assigned_to: z.string().nullable().optional(),
  lead_id: z.string().nullable().optional(),
  client_id: z.string().nullable().optional(),
  category: z.string().optional().default("General"),
});

export async function POST(req: Request) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const body = await req.json();
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid task data" }, { status: 400 });
  }

  const d = parsed.data;
  const db = getDb();
  const id = crypto.randomUUID();

  db.prepare(
    `INSERT INTO tasks (id, title, description, due_date, priority, status, assigned_to, lead_id, client_id, category)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    d.title.trim(),
    d.description.trim() || null,
    d.due_date || null,
    d.priority,
    d.status,
    d.assigned_to || auth.user.id,
    d.lead_id || null,
    d.client_id || null,
    d.category
  );

  const task = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id);
  return NextResponse.json({ task }, { status: 201 });
}
