import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { PAYMENT_STATUSES, PROJECT_STATUSES } from "@/lib/types";

const convertSchema = z.object({
  contract_value: z.number().min(0).default(0),
  payment_status: z.enum(PAYMENT_STATUSES).default("Pending"),
  project_name: z.string().optional(),
  project_status: z.enum(PROJECT_STATUSES).default("Discovery"),
  notes: z.string().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  const parsed = convertSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid conversion payload" }, { status: 400 });
  }

  const db = getDb();
  const lead = db.prepare("SELECT * FROM leads WHERE id = ?").get(id) as
    | {
        id: string;
        full_name: string;
        email: string;
        phone: string | null;
        company: string | null;
        website: string | null;
        industry: string | null;
        estimated_budget: number | null;
        project_type: string | null;
        project_requirements: string | null;
      }
    | undefined;

  if (!lead) {
    return NextResponse.json({ error: "Lead not found" }, { status: 404 });
  }

  const existingClient = db
    .prepare("SELECT * FROM clients WHERE lead_id = ?")
    .get(id);
  if (existingClient) {
    return NextResponse.json(
      { error: "Lead is already converted to a client", client: existingClient },
      { status: 409 }
    );
  }

  const clientId = crypto.randomUUID();
  const contractVal =
    parsed.data.contract_value || lead.estimated_budget || 0;

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO clients (
        id, lead_id, full_name, email, phone, company, website, industry,
        contract_value, payment_status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      clientId,
      lead.id,
      lead.full_name,
      lead.email,
      lead.phone,
      lead.company,
      lead.website,
      lead.industry,
      contractVal,
      parsed.data.payment_status,
      parsed.data.notes || lead.project_requirements || null
    );

    db.prepare(
      "UPDATE leads SET stage = 'Won', updated_at = datetime('now') WHERE id = ?"
    ).run(lead.id);

    // Link historical meetings & notes to the new client as well
    db.prepare("UPDATE meetings SET client_id = ? WHERE lead_id = ?").run(
      clientId,
      lead.id
    );
    db.prepare("UPDATE notes SET client_id = ? WHERE lead_id = ?").run(
      clientId,
      lead.id
    );

    const projName =
      parsed.data.project_name?.trim() ||
      `${lead.company || lead.full_name} — ${lead.project_type || "Web Project"}`;
    db.prepare(
      `INSERT INTO projects (id, client_id, name, description, status, budget, start_date)
       VALUES (?, ?, ?, ?, ?, ?, date('now'))`
    ).run(
      crypto.randomUUID(),
      clientId,
      projName,
      lead.project_requirements || null,
      parsed.data.project_status,
      contractVal
    );
  });

  tx();

  logActivity({
    entityType: "client",
    entityId: clientId,
    actorId: auth.user.id,
    action: "lead_converted",
    summary: `Converted ${lead.full_name} (${lead.company || "Individual"}) to active client ($${contractVal.toLocaleString()})`,
  });

  const client = db.prepare("SELECT * FROM clients WHERE id = ?").get(clientId);
  return NextResponse.json({ client }, { status: 201 });
}
