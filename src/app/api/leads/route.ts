import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { LEAD_STAGES } from "@/lib/types";

export async function GET(req: Request) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search")?.trim() || "";
  const stage = searchParams.get("stage") || "";
  const source = searchParams.get("source") || "";
  const sort = searchParams.get("sort") || "created_desc";

  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];

  if (search) {
    where.push(
      "(lower(l.full_name) LIKE ? OR lower(l.email) LIKE ? OR lower(COALESCE(l.company,'')) LIKE ? OR lower(COALESCE(l.industry,'')) LIKE ?)"
    );
    const q = `%${search.toLowerCase()}%`;
    params.push(q, q, q, q);
  }
  if (stage && stage !== "ALL") {
    where.push("l.stage = ?");
    params.push(stage);
  }
  if (source && source !== "ALL") {
    where.push("l.source = ?");
    params.push(source);
  }

  let orderBy = "l.created_at DESC";
  if (sort === "budget_desc") orderBy = "COALESCE(l.estimated_budget, 0) DESC";
  if (sort === "name_asc") orderBy = "l.full_name ASC";
  if (sort === "follow_up") orderBy = "COALESCE(l.next_follow_up_at, '9999-12-31') ASC";

  const sql = `
    SELECT l.*, u.name as assignee_name,
      (SELECT COUNT(*) FROM meetings m WHERE m.lead_id = l.id) as meeting_count,
      (SELECT COUNT(*) FROM clients c WHERE c.lead_id = l.id) as is_converted
    FROM leads l
    LEFT JOIN users u ON l.assigned_to = u.id
    ${where.length ? "WHERE " + where.join(" AND ") : ""}
    ORDER BY ${orderBy}
  `;

  const leads = db.prepare(sql).all(...params);
  return NextResponse.json({ leads });
}

const createLeadSchema = z.object({
  full_name: z.string().optional().default(""),
  email: z.string().optional().default(""),
  phone: z.string().optional().default(""),
  company: z.string().optional().default(""),
  website: z.string().optional().default(""),
  industry: z.string().optional().default(""),
  source: z.string().optional().default("Manual Entry"),
  estimated_budget: z.union([z.number(), z.string()]).optional(),
  project_type: z.string().optional().default(""),
  project_requirements: z.string().optional().default(""),
  preferred_communication: z.string().optional().default("Email"),
  stage: z.enum(LEAD_STAGES).optional().default("New Lead"),
  tags: z.array(z.string()).optional().default([]),
  assigned_to: z.string().nullable().optional(),
  next_follow_up_at: z.string().nullable().optional(),
  allowDuplicate: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const body = await req.json();
  const parsed = createLeadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid lead data", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const db = getDb();
  const cleanEmail = d.email.trim().toLowerCase();
  const cleanName = d.full_name.trim() || d.company.trim() || cleanEmail || "Untitled Lead";

  if (!d.allowDuplicate && cleanEmail) {
    const dup = db
      .prepare("SELECT id, full_name, email FROM leads WHERE lower(email) = lower(?)")
      .get(cleanEmail) as { id: string; full_name: string; email: string } | undefined;
    if (dup) {
      return NextResponse.json(
        {
          error: `Duplicate lead detected: ${dup.full_name} (${dup.email}) already exists.`,
          duplicate: dup,
        },
        { status: 409 }
      );
    }
  }

  const id = crypto.randomUUID();
  const budget =
    d.estimated_budget !== undefined && d.estimated_budget !== ""
      ? Number(String(d.estimated_budget).replace(/[^0-9.]/g, "")) || null
      : null;

  const assignee = d.assigned_to || auth.user.id;

  db.prepare(
    `INSERT INTO leads (
      id, full_name, email, phone, company, website, industry, source,
      estimated_budget, project_type, project_requirements, preferred_communication,
      stage, tags_json, assigned_to, next_follow_up_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    cleanName,
    cleanEmail,
    d.phone.trim() || null,
    d.company.trim() || null,
    d.website.trim() || null,
    d.industry.trim() || null,
    d.source,
    budget,
    d.project_type.trim() || null,
    d.project_requirements.trim() || null,
    d.preferred_communication,
    d.stage,
    JSON.stringify(d.tags),
    assignee,
    d.next_follow_up_at || null
  );

  logActivity({
    entityType: "lead",
    entityId: id,
    actorId: auth.user.id,
    action: "lead_created",
    summary: `Created lead ${d.full_name.trim()}${d.company ? ` (${d.company})` : ""}`,
  });

  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(id);
  return NextResponse.json({ lead }, { status: 201 });
}
