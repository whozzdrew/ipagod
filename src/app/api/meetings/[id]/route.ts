import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { hasSlotConflict } from "@/lib/scheduling";
import { logActivity } from "@/lib/activity";
import { MEETING_STATUSES } from "@/lib/types";
import {
  deleteGoogleCalendarEvent,
  updateGoogleCalendarEvent,
} from "@/lib/google-calendar";
import { buildBrandedEmailHtml, sendTransactionalEmail } from "@/lib/email";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const db = getDb();

  const meeting = db
    .prepare(
      `SELECT m.*, mt.name as meeting_type_name, u.name as assignee_name
       FROM meetings m
       LEFT JOIN meeting_types mt ON m.meeting_type_id = mt.id
       LEFT JOIN users u ON m.assigned_to = u.id
       WHERE m.id = ?`
    )
    .get(id);

  if (!meeting) {
    return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }

  const answers = db
    .prepare("SELECT * FROM booking_answers WHERE meeting_id = ?")
    .all(id);

  return NextResponse.json({ meeting, answers });
}

const patchMeetingSchema = z.object({
  status: z.enum(MEETING_STATUSES).optional(),
  start_time: z.string().datetime().optional(),
  end_time: z.string().datetime().optional(),
  assigned_to: z.string().nullable().optional(),
  lead_id: z.string().nullable().optional(),
  internal_notes: z.string().nullable().optional(),
  outcome: z.string().nullable().optional(),
  location_value: z.string().nullable().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const body = await req.json();
  const parsed = patchMeetingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid meeting update" }, { status: 400 });
  }

  const db = getDb();
  const existing = db.prepare("SELECT * FROM meetings WHERE id = ?").get(id) as
    | {
        id: string;
        title: string;
        client_name: string;
        client_email: string;
        lead_id: string | null;
        start_time: string;
        end_time: string;
        timezone: string;
        status: string;
        google_event_id: string | null;
      }
    | undefined;

  if (!existing) {
    return NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }

  const d = parsed.data;
  const newStart = d.start_time || existing.start_time;
  const newEnd = d.end_time || existing.end_time;

  if (d.start_time || d.end_time) {
    if (
      hasSlotConflict({
        startIso: newStart,
        endIso: newEnd,
        excludeMeetingId: id,
      })
    ) {
      return NextResponse.json(
        { error: "Rescheduled time conflicts with another meeting" },
        { status: 409 }
      );
    }
  }

  const updates: string[] = [];
  const values: unknown[] = [];

  for (const [k, v] of Object.entries(d)) {
    if (v !== undefined) {
      updates.push(`${k} = ?`);
      values.push(v);
    }
  }

  if (updates.length > 0) {
    updates.push("updated_at = datetime('now')");
    values.push(id);
    db.prepare(`UPDATE meetings SET ${updates.join(", ")} WHERE id = ?`).run(
      ...values
    );
  }

  if (existing.google_event_id) {
    if (d.status === "canceled") {
      await deleteGoogleCalendarEvent(existing.google_event_id);
    } else if (d.start_time || d.end_time) {
      await updateGoogleCalendarEvent(existing.google_event_id, {
        startIso: newStart,
        endIso: newEnd,
      });
    }
  }

  if (d.status === "completed" && existing.lead_id) {
    db.prepare(
      `UPDATE leads
       SET stage = CASE WHEN stage IN ('New Lead', 'Contacted', 'Meeting Scheduled') THEN 'Meeting Completed' ELSE stage END,
           last_contact_at = datetime('now'),
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(existing.lead_id);
  }

  if (d.status === "canceled") {
    const settings = db.prepare("SELECT * FROM agency_settings LIMIT 1").get() as {
      agency_name: string;
      accent_color: string;
    };
    await sendTransactionalEmail({
      to: existing.client_email,
      subject: `Canceled: ${existing.title}`,
      templateName: "booking_cancellation",
      meetingId: id,
      leadId: existing.lead_id,
      html: buildBrandedEmailHtml({
        agencyName: settings.agency_name,
        accentColor: settings.accent_color,
        heading: "Meeting canceled",
        bodyHtml: `<p>Hi ${existing.client_name},</p><p>Your meeting <strong>${existing.title}</strong> has been canceled.</p>`,
      }),
    });
  }

  logActivity({
    entityType: "meeting",
    entityId: id,
    actorId: auth.user.id,
    action: "meeting_updated",
    summary: `Updated "${existing.title}"${d.status ? ` (status: ${d.status})` : ""}`,
  });

  const meeting = db.prepare("SELECT * FROM meetings WHERE id = ?").get(id);
  return NextResponse.json({ meeting });
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  const { id } = await context.params;
  const db = getDb();
  const existing = db
    .prepare("SELECT google_event_id FROM meetings WHERE id = ?")
    .get(id) as { google_event_id: string | null } | undefined;

  if (existing?.google_event_id) {
    await deleteGoogleCalendarEvent(existing.google_event_id);
  }
  db.prepare("DELETE FROM meetings WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
