import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { PAYMENT_STATUSES } from "@/lib/types";

export async function GET(req: Request) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search")?.trim() || "";
  const format = searchParams.get("format");

  const db = getDb();
  const where = search
    ? "WHERE lower(c.full_name) LIKE ? OR lower(c.email) LIKE ? OR lower(COALESCE(c.company,'')) LIKE ?"
    : "";
  const q = `%${search.toLowerCase()}%`;
  const params = search ? [q, q, q] : [];

  const clients = db
    .prepare(
      `SELECT c.*,
        (SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id) as project_count
       FROM clients c
       ${where}
       ORDER BY c.created_at DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  if (format === "csv") {
    const headers = [
      "id",
      "full_name",
      "email",
      "phone",
      "company",
      "industry",
      "contract_value",
      "payment_status",
      "converted_at",
    ];
    const esc = (v: unknown) => {
      const s = v == null ? "" : String(v);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [
      headers.join(","),
      ...clients.map((c) => headers.map((h) => esc(c[h])).join(",")),
    ].join("\n");
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="clients-export.csv"',
      },
    });
  }

  const projects = db
    .prepare("SELECT * FROM projects ORDER BY created_at DESC")
    .all();

  return NextResponse.json({ clients, projects });
}

const createClientSchema = z.object({
  full_name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional().default(""),
  company: z.string().optional().default(""),
  website: z.string().optional().default(""),
  industry: z.string().optional().default(""),
  contract_value: z.number().min(0).default(0),
  payment_status: z.enum(PAYMENT_STATUSES).default("Pending"),
  notes: z.string().optional().default(""),
});

export async function POST(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales"]);
  if ("error" in auth) return auth.error;

  const body = await req.json();
  const parsed = createClientSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid client data" }, { status: 400 });
  }

  const d = parsed.data;
  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO clients (id, full_name, email, phone, company, website, industry, contract_value, payment_status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    d.full_name.trim(),
    d.email.trim().toLowerCase(),
    d.phone.trim() || null,
    d.company.trim() || null,
    d.website.trim() || null,
    d.industry.trim() || null,
    d.contract_value,
    d.payment_status,
    d.notes.trim() || null
  );

  logActivity({
    entityType: "client",
    entityId: id,
    actorId: auth.user.id,
    action: "client_created",
    summary: `Added client ${d.full_name.trim()}`,
  });

  const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(id);
  return NextResponse.json({ client }, { status: 201 });
}
