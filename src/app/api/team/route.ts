import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { hashPassword } from "@/lib/auth-crypto";
import { USER_ROLES } from "@/lib/types";

export async function GET() {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const db = getDb();
  const members = db
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, u.timezone, u.created_at,
              tm.job_title, tm.is_active,
              (SELECT COUNT(*) FROM leads l WHERE l.assigned_to = u.id) as lead_count,
              (SELECT COUNT(*) FROM meetings m WHERE m.assigned_to = u.id AND m.status IN ('scheduled','rescheduled')) as meeting_count
       FROM users u
       LEFT JOIN team_members tm ON tm.user_id = u.id
       ORDER BY u.created_at ASC`
    )
    .all();

  const activities = db
    .prepare(
      `SELECT a.*, u.name as actor_name
       FROM activities a
       LEFT JOIN users u ON a.actor_id = u.id
       ORDER BY a.created_at DESC
       LIMIT 15`
    )
    .all();

  return NextResponse.json({ members, activities });
}

const addMemberSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8).default("Agency2026!"),
  role: z.enum(USER_ROLES).default("Sales"),
  job_title: z.string().optional().default("Team Member"),
  timezone: z.string().optional().default("America/New_York"),
});

export async function POST(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  const body = await req.json();
  const parsed = addMemberSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid team member data" }, { status: 400 });
  }

  const d = parsed.data;
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM users WHERE lower(email) = lower(?)")
    .get(d.email.trim());
  if (existing) {
    return NextResponse.json(
      { error: "A user with this email already exists" },
      { status: 409 }
    );
  }

  const userId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO users (id, email, password_hash, name, role, timezone)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    userId,
    d.email.trim().toLowerCase(),
    hashPassword(d.password),
    d.name.trim(),
    d.role,
    d.timezone
  );

  const team = db.prepare("SELECT id FROM teams LIMIT 1").get() as
    | { id: string }
    | undefined;
  if (team) {
    db.prepare(
      `INSERT INTO team_members (id, team_id, user_id, role, job_title, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`
    ).run(crypto.randomUUID(), team.id, userId, d.role, d.job_title);
  }

  return NextResponse.json({ ok: true, id: userId }, { status: 201 });
}

export async function PATCH(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  const body = await req.json();
  if (!body.id) {
    return NextResponse.json({ error: "Member id required" }, { status: 400 });
  }

  const db = getDb();
  if (body.role && USER_ROLES.includes(body.role)) {
    db.prepare("UPDATE users SET role = ? WHERE id = ?").run(body.role, body.id);
    db.prepare("UPDATE team_members SET role = ? WHERE user_id = ?").run(
      body.role,
      body.id
    );
  }
  if (body.job_title !== undefined) {
    db.prepare("UPDATE team_members SET job_title = ? WHERE user_id = ?").run(
      body.job_title,
      body.id
    );
  }
  return NextResponse.json({ ok: true });
}
