import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { generateToken } from "@/lib/auth-crypto";
import { hasSlotConflict } from "@/lib/scheduling";
import { logActivity } from "@/lib/activity";
import { sendBookingConfirmationEmails } from "@/lib/email";
import { createGoogleCalendarEvent } from "@/lib/google-calendar";

export async function GET(req: Request) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const status = searchParams.get("status");
  const leadId = searchParams.get("leadId");
  const search = searchParams.get("search")?.trim() || "";

  const db = getDb();
  const where: string[] = [];
  const params: unknown[] = [];

  if (status && status !== "ALL") {
    where.push("m.status = ?");
    params.push(status);
  }
  if (leadId) {
    where.push("m.lead_id = ?");
    params.push(leadId);
  }
  if (search) {
    where.push(
      "(lower(m.title) LIKE ? OR lower(m.client_name) LIKE ? OR lower(m.client_email) LIKE ? OR lower(COALESCE(m.company,'')) LIKE ?)"
    );
    const q = `%${search.toLowerCase()}%`;
    params.push(q, q, q, q);
  }

  const meetings = db
    .prepare(
      `SELECT m.*, mt.name as meeting_type_name, mt.color as meeting_type_color,
              mt.duration_minutes, u.name as assignee_name
       FROM meetings m
       LEFT JOIN meeting_types mt ON m.meeting_type_id = mt.id
       LEFT JOIN users u ON m.assigned_to = u.id
       ${where.length ? "WHERE " + where.join(" AND ") : ""}
       ORDER BY m.start_time ASC`
    )
    .all(...params);

  return NextResponse.json({ meetings });
}

const createMeetingSchema = z.object({
  meeting_type_id: z.string().nullable().optional(),
  lead_id: z.string().nullable().optional(),
  client_id: z.string().nullable().optional(),
  assigned_to: z.string().nullable().optional(),
  title: z.string().min(2),
  client_name: z.string().min(2),
  client_email: z.string().email(),
  client_phone: z.string().optional().default(""),
  company: z.string().optional().default(""),
  start_time: z.string().datetime(),
  end_time: z.string().datetime(),
  timezone: z.string().default("America/New_York"),
  location_type: z.enum(["google_meet", "zoom", "phone", "custom"]).default("google_meet"),
  location_value: z.string().optional().default(""),
  project_summary: z.string().optional().default(""),
  internal_notes: z.string().optional().default(""),
  send_invite: z.boolean().optional().default(true),
});

export async function POST(req: Request) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const body = await req.json();
  const parsed = createMeetingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid meeting details", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (
    hasSlotConflict({
      startIso: d.start_time,
      endIso: d.end_time,
    })
  ) {
    return NextResponse.json(
      { error: "Time slot conflicts with an existing scheduled meeting" },
      { status: 409 }
    );
  }

  const db = getDb();
  const id = crypto.randomUUID();
  const manageToken = generateToken(18);

  // Auto-associate with lead by email if lead_id not provided
  let resolvedLeadId = d.lead_id || null;
  if (!resolvedLeadId) {
    const existingLead = db
      .prepare("SELECT id FROM leads WHERE lower(email) = lower(?) LIMIT 1")
      .get(d.client_email.trim()) as { id: string } | undefined;
    if (existingLead) resolvedLeadId = existingLead.id;
  }

  db.prepare(
    `INSERT INTO meetings (
      id, meeting_type_id, lead_id, client_id, assigned_to, title, client_name,
      client_email, client_phone, company, start_time, end_time, timezone,
      status, location_type, location_value, project_summary, internal_notes, manage_token
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?, ?, ?)`
  ).run(
    id,
    d.meeting_type_id || null,
    resolvedLeadId,
    d.client_id || null,
    d.assigned_to || auth.user.id,
    d.title.trim(),
    d.client_name.trim(),
    d.client_email.trim().toLowerCase(),
    d.client_phone.trim() || null,
    d.company.trim() || null,
    d.start_time,
    d.end_time,
    d.timezone,
    d.location_type,
    d.location_value.trim() || d.location_type,
    d.project_summary.trim() || null,
    d.internal_notes.trim() || null,
    manageToken
  );

  const googleEventId = await createGoogleCalendarEvent({
    summary: d.title.trim(),
    description: d.project_summary || "",
    location: d.location_value || d.location_type,
    startIso: d.start_time,
    endIso: d.end_time,
    attendeeEmail: d.client_email.trim(),
  });
  if (googleEventId) {
    db.prepare("UPDATE meetings SET google_event_id = ? WHERE id = ?").run(
      googleEventId,
      id
    );
  }

  if (d.send_invite) {
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    await sendBookingConfirmationEmails({
      meetingId: id,
      title: d.title.trim(),
      clientName: d.client_name.trim(),
      clientEmail: d.client_email.trim(),
      startTime: d.start_time,
      endTime: d.end_time,
      timezone: d.timezone,
      location: d.location_value || d.location_type,
      manageUrl: `${baseUrl}/book/manage/${manageToken}`,
      leadId: resolvedLeadId,
    });
  }

  logActivity({
    entityType: "meeting",
    entityId: id,
    actorId: auth.user.id,
    action: "meeting_created",
    summary: `Scheduled "${d.title.trim()}" with ${d.client_name.trim()}`,
  });

  const meeting = db.prepare("SELECT * FROM meetings WHERE id = ?").get(id);
  return NextResponse.json({ meeting }, { status: 201 });
}
