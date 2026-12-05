import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { hashPassword } from "@/lib/auth-crypto";
import { attachSessionCookie } from "@/lib/auth";

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  agencyName: z.string().optional(),
  timezone: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = registerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Name, valid email, and password (8+ chars) are required" },
        { status: 400 }
      );
    }

    const db = getDb();
    const existing = db
      .prepare("SELECT id FROM users WHERE lower(email) = lower(?)")
      .get(parsed.data.email.trim());
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 409 }
      );
    }

    const userCount = (
      db.prepare("SELECT COUNT(*) as c FROM users").get() as { c: number }
    ).c;
    const isFirstUser = userCount === 0;
    const role = isFirstUser ? "Owner" : "Sales";

    const id = crypto.randomUUID();
    const tz = parsed.data.timezone || "America/New_York";
    const email = parsed.data.email.trim().toLowerCase();
    const name = parsed.data.name.trim();

    db.prepare(
      `INSERT INTO users (id, email, password_hash, name, role, timezone)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(id, email, hashPassword(parsed.data.password), name, role, tz);

    let team = db.prepare("SELECT id FROM teams LIMIT 1").get() as
      | { id: string }
      | undefined;

    if (!team) {
      const agencyName = parsed.data.agencyName?.trim() || `${name}'s Agency`;
      const teamId = crypto.randomUUID();
      const slug =
        agencyName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "agency";
      db.prepare("INSERT INTO teams (id, name, slug) VALUES (?, ?, ?)").run(
        teamId,
        agencyName,
        `${slug}-${crypto.randomBytes(2).toString("hex")}`
      );
      team = { id: teamId };

      db.prepare(
        `UPDATE agency_settings
         SET agency_name = ?, contact_email = ?, timezone = ?, updated_at = datetime('now')`
      ).run(agencyName, email, tz);
    }

    db.prepare(
      `INSERT INTO team_members (id, team_id, user_id, role, job_title, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`
    ).run(
      crypto.randomUUID(),
      team.id,
      id,
      role,
      isFirstUser ? "Founder & Owner" : "Team Member"
    );

    const res = NextResponse.json(
      {
        user: { id, email, name, role, timezone: tz },
      },
      { status: 201 }
    );
    attachSessionCookie(res, id);
    return res;
  } catch (err) {
    console.error("Register error:", err);
    return NextResponse.json({ error: "Registration failed" }, { status: 500 });
  }
}
