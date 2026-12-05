import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { hasSlotConflict } from "@/lib/scheduling";
import { logActivity } from "@/lib/activity";
import { buildBrandedEmailHtml, sendTransactionalEmail } from "@/lib/email";
import {
  deleteGoogleCalendarEvent,
  updateGoogleCalendarEvent,
} from "@/lib/google-calendar";
import type { MeetingType } from "@/lib/types";

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const db = getDb();

  const meeting = db
    .prepare(
      `SELECT m.id, m.meeting_type_id, m.title, m.client_name, m.client_email,
              m.start_time, m.end_time, m.timezone, m.status, m.location_type,
              m.location_value, m.manage_token, mt.name as meeting_type_name,
              mt.duration_minutes
       FROM meetings m
       LEFT JOIN meeting_types mt ON m.meeting_type_id = mt.id
       WHERE m.manage_token = ?`
    )
    .get(token);

  if (!meeting) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }

  const settings = db
    .prepare(
      "SELECT agency_name, primary_color, accent_color, contact_email, timezone FROM agency_settings LIMIT 1"
    )
    .get();

  return NextResponse.json({ meeting, settings });
}

const rescheduleSchema = z.object({
  startIso: z.string().datetime(),
  timezone: z.string().optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const body = await req.json();
  const parsed = rescheduleSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Valid startIso is required" }, { status: 400 });
  }

  const db = getDb();
  const meeting = db
    .prepare("SELECT * FROM meetings WHERE manage_token = ?")
    .get(token) as
    | {
        id: string;
        meeting_type_id: string | null;
        lead_id: string | null;
        title: string;
        client_name: string;
        client_email: string;
        start_time: string;
        end_time: string;
        timezone: string;
        status: string;
        google_event_id: string | null;
      }
    | undefined;

  if (!meeting) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }
  if (meeting.status === "canceled") {
    return NextResponse.json(
      { error: "Canceled meetings cannot be rescheduled" },
      { status: 400 }
    );
  }

  const mt = meeting.meeting_type_id
    ? (db
        .prepare("SELECT * FROM meeting_types WHERE id = ?")
        .get(meeting.meeting_type_id) as MeetingType | undefined)
    : undefined;

  const durationMin = mt?.duration_minutes || 30;
  const newStart = new Date(parsed.data.startIso);
  if (Number.isNaN(newStart.getTime()) || newStart.getTime() < Date.now()) {
    return NextResponse.json({ error: "Invalid future time slot" }, { status: 400 });
  }
  const newEndIso = new Date(newStart.getTime() + durationMin * 60000).toISOString();

  if (
    hasSlotConflict({
      startIso: parsed.data.startIso,
      endIso: newEndIso,
      bufferBeforeMinutes: mt?.buffer_before_minutes || 0,
      bufferAfterMinutes: mt?.buffer_after_minutes || 0,
      excludeMeetingId: meeting.id,
    })
  ) {
    return NextResponse.json(
      { error: "Selected slot is no longer available" },
      { status: 409 }
    );
  }

  const tz = parsed.data.timezone || meeting.timezone;
  db.prepare(
    `UPDATE meetings
     SET start_time = ?, end_time = ?, timezone = ?, status = 'rescheduled', updated_at = datetime('now')
     WHERE id = ?`
  ).run(parsed.data.startIso, newEndIso, tz, meeting.id);

  if (meeting.google_event_id) {
    await updateGoogleCalendarEvent(meeting.google_event_id, {
      startIso: parsed.data.startIso,
      endIso: newEndIso,
    });
  }

  if (meeting.lead_id) {
    logActivity({
      entityType: "lead",
      entityId: meeting.lead_id,
      action: "meeting_rescheduled",
      summary: `${meeting.client_name} rescheduled ${meeting.title}`,
    });
  }

  const settings = db.prepare("SELECT * FROM agency_settings LIMIT 1").get() as {
    agency_name: string;
    accent_color: string;
  };
  await sendTransactionalEmail({
    to: meeting.client_email,
    subject: `Rescheduled: ${meeting.title}`,
    templateName: "meeting_rescheduled",
    meetingId: meeting.id,
    leadId: meeting.lead_id,
    html: buildBrandedEmailHtml({
      agencyName: settings.agency_name,
      accentColor: settings.accent_color,
      heading: "Your meeting has been rescheduled",
      bodyHtml: `<p>Hi ${meeting.client_name},</p><p>Your meeting <strong>${meeting.title}</strong> is now set for <strong>${new Intl.DateTimeFormat("en-US", { timeZone: tz, dateStyle: "full", timeStyle: "short" }).format(newStart)}</strong> (${tz}).</p>`,
    }),
  });

  return NextResponse.json({
    ok: true,
    startTime: parsed.data.startIso,
    endTime: newEndIso,
    timezone: tz,
  });
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  let reason = "";
  try {
    const body = await req.json();
    reason = body?.reason || "";
  } catch {
    // optional body
  }

  const db = getDb();
  const meeting = db
    .prepare("SELECT * FROM meetings WHERE manage_token = ?")
    .get(token) as
    | {
        id: string;
        lead_id: string | null;
        title: string;
        client_name: string;
        client_email: string;
        google_event_id: string | null;
      }
    | undefined;

  if (!meeting) {
    return NextResponse.json({ error: "Booking not found" }, { status: 404 });
  }

  db.prepare(
    `UPDATE meetings
     SET status = 'canceled',
         outcome = COALESCE(NULLIF(?, ''), outcome),
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(reason ? `Canceled by client: ${reason}` : "Canceled by client", meeting.id);

  if (meeting.google_event_id) {
    await deleteGoogleCalendarEvent(meeting.google_event_id);
  }

  if (meeting.lead_id) {
    logActivity({
      entityType: "lead",
      entityId: meeting.lead_id,
      action: "meeting_canceled",
      summary: `${meeting.client_name} canceled ${meeting.title}`,
    });
  }

  const settings = db.prepare("SELECT * FROM agency_settings LIMIT 1").get() as {
    agency_name: string;
    accent_color: string;
  };
  await sendTransactionalEmail({
    to: meeting.client_email,
    subject: `Canceled: ${meeting.title}`,
    templateName: "booking_cancellation",
    meetingId: meeting.id,
    leadId: meeting.lead_id,
    html: buildBrandedEmailHtml({
      agencyName: settings.agency_name,
      accentColor: settings.accent_color,
      heading: "Your meeting has been canceled",
      bodyHtml: `<p>Hi ${meeting.client_name},</p><p>Your meeting <strong>${meeting.title}</strong> has been canceled.</p>`,
    }),
  });

  return NextResponse.json({ ok: true });
}
