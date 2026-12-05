import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { hasSlotConflict } from "@/lib/scheduling";
import { generateToken } from "@/lib/auth-crypto";
import { logActivity } from "@/lib/activity";
import { sendBookingConfirmationEmails } from "@/lib/email";
import { createGoogleCalendarEvent } from "@/lib/google-calendar";
import type { MeetingType } from "@/lib/types";

const bookSchema = z.object({
  meetingTypeId: z.string().min(1),
  startIso: z.string().datetime(),
  timezone: z.string().min(1),
  fullName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional().default(""),
  company: z.string().optional().default(""),
  website: z.string().optional().default(""),
  industry: z.string().optional().default(""),
  projectType: z.string().optional().default(""),
  estimatedBudget: z.union([z.number(), z.string()]).optional(),
  preferredCommunication: z.string().optional().default("Google Meet"),
  additionalInfo: z.string().optional().default(""),
  answers: z
    .array(
      z.object({
        questionId: z.string().nullable().optional(),
        questionLabel: z.string(),
        answerText: z.string(),
      })
    )
    .optional()
    .default([]),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = bookSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please complete all required booking fields", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const db = getDb();

    const meetingType = db
      .prepare("SELECT * FROM meeting_types WHERE id = ? AND is_active = 1")
      .get(d.meetingTypeId) as MeetingType | undefined;

    if (!meetingType) {
      return NextResponse.json({ error: "Meeting type not found" }, { status: 404 });
    }

    const startMs = new Date(d.startIso).getTime();
    if (Number.isNaN(startMs) || startMs < Date.now()) {
      return NextResponse.json({ error: "Selected time slot is in the past" }, { status: 400 });
    }
    const endIso = new Date(startMs + meetingType.duration_minutes * 60000).toISOString();

    const budgetNum =
      d.estimatedBudget !== undefined && d.estimatedBudget !== ""
        ? Number(String(d.estimatedBudget).replace(/[^0-9.]/g, "")) || null
        : null;

    const meetingId = crypto.randomUUID();
    const manageToken = generateToken(18);
    let leadId: string;
    let isNewLead = false;

    // Atomic transaction: verify no conflict, upsert lead by email, insert meeting + answers
    const tx = db.transaction(() => {
      if (
        hasSlotConflict({
          startIso: d.startIso,
          endIso,
          bufferBeforeMinutes: meetingType.buffer_before_minutes,
          bufferAfterMinutes: meetingType.buffer_after_minutes,
        })
      ) {
        throw new Error("SLOT_TAKEN");
      }

      const existingLead = db
        .prepare("SELECT id, stage FROM leads WHERE lower(email) = lower(?) LIMIT 1")
        .get(d.email.trim()) as { id: string; stage: string } | undefined;

      if (existingLead) {
        leadId = existingLead.id;
        db.prepare(
          `UPDATE leads
           SET full_name = COALESCE(NULLIF(?, ''), full_name),
               phone = COALESCE(NULLIF(?, ''), phone),
               company = COALESCE(NULLIF(?, ''), company),
               website = COALESCE(NULLIF(?, ''), website),
               industry = COALESCE(NULLIF(?, ''), industry),
               project_type = COALESCE(NULLIF(?, ''), project_type),
               estimated_budget = COALESCE(?, estimated_budget),
               preferred_communication = COALESCE(NULLIF(?, ''), preferred_communication),
               stage = CASE WHEN stage IN ('New Lead', 'Contacted') THEN 'Meeting Scheduled' ELSE stage END,
               last_contact_at = datetime('now'),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          d.fullName.trim(),
          d.phone.trim(),
          d.company.trim(),
          d.website.trim(),
          d.industry.trim(),
          d.projectType.trim(),
          budgetNum,
          d.preferredCommunication,
          leadId
        );
      } else {
        isNewLead = true;
        leadId = crypto.randomUUID();
        // Round-robin or first active sales/owner user
        const defaultAssignee = db
          .prepare(
            "SELECT id FROM users WHERE role IN ('Sales', 'Owner') ORDER BY CASE WHEN role = 'Sales' THEN 0 ELSE 1 END LIMIT 1"
          )
          .get() as { id: string } | undefined;

        db.prepare(
          `INSERT INTO leads (
            id, full_name, email, phone, company, website, industry, source,
            estimated_budget, project_type, project_requirements, preferred_communication,
            stage, assigned_to, last_contact_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'Website Booking', ?, ?, ?, ?, 'Meeting Scheduled', ?, datetime('now'))`
        ).run(
          leadId,
          d.fullName.trim(),
          d.email.trim().toLowerCase(),
          d.phone.trim() || null,
          d.company.trim() || null,
          d.website.trim() || null,
          d.industry.trim() || null,
          budgetNum,
          d.projectType.trim() || meetingType.name,
          d.additionalInfo.trim() || null,
          d.preferredCommunication,
          defaultAssignee?.id || null
        );
      }

      const defaultHost = db
        .prepare("SELECT id FROM users WHERE role IN ('Sales', 'Owner') LIMIT 1")
        .get() as { id: string } | undefined;

      const title = `${meetingType.name} — ${d.fullName.trim()}`;
      db.prepare(
        `INSERT INTO meetings (
          id, meeting_type_id, lead_id, assigned_to, title, client_name, client_email,
          client_phone, company, start_time, end_time, timezone, status,
          location_type, location_value, project_summary, manage_token
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', ?, ?, ?, ?)`
      ).run(
        meetingId,
        meetingType.id,
        leadId,
        defaultHost?.id || null,
        title,
        d.fullName.trim(),
        d.email.trim().toLowerCase(),
        d.phone.trim() || null,
        d.company.trim() || null,
        d.startIso,
        endIso,
        d.timezone,
        meetingType.location_type,
        meetingType.location_value || "Video / Phone",
        d.additionalInfo.trim() || d.projectType.trim() || null,
        manageToken
      );

      const insertAns = db.prepare(
        `INSERT INTO booking_answers (id, meeting_id, question_id, question_label, answer_text)
         VALUES (?, ?, ?, ?, ?)`
      );
      for (const ans of d.answers) {
        if (ans.answerText.trim()) {
          insertAns.run(
            crypto.randomUUID(),
            meetingId,
            ans.questionId || null,
            ans.questionLabel,
            ans.answerText.trim()
          );
        }
      }
    });

    try {
      tx();
    } catch (e) {
      if (e instanceof Error && e.message === "SLOT_TAKEN") {
        return NextResponse.json(
          { error: "This time slot was just booked. Please select another time." },
          { status: 409 }
        );
      }
      throw e;
    }

    logActivity({
      entityType: "lead",
      entityId: leadId!,
      action: isNewLead ? "lead_created_via_booking" : "meeting_booked",
      summary: `${d.fullName.trim()} booked ${meetingType.name}`,
      metadata: { meetingId, startIso: d.startIso },
    });

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const manageUrl = `${baseUrl}/book/manage/${manageToken}`;
    const locationStr = meetingType.location_value || meetingType.location_type;

    // Sync Google Calendar if connected
    const googleEventId = await createGoogleCalendarEvent({
      summary: `${meetingType.name} — ${d.fullName.trim()}`,
      description: `Client: ${d.fullName} (${d.email})\nCompany: ${d.company || "N/A"}\nManage: ${manageUrl}`,
      location: locationStr,
      startIso: d.startIso,
      endIso,
      attendeeEmail: d.email.trim(),
    });
    if (googleEventId) {
      db.prepare("UPDATE meetings SET google_event_id = ? WHERE id = ?").run(
        googleEventId,
        meetingId
      );
    }

    // Send confirmation + agency notification email (logs cleanly if RESEND_API_KEY missing)
    await sendBookingConfirmationEmails({
      meetingId,
      title: `${meetingType.name} — ${d.fullName.trim()}`,
      clientName: d.fullName.trim(),
      clientEmail: d.email.trim(),
      startTime: d.startIso,
      endTime: endIso,
      timezone: d.timezone,
      location: locationStr,
      manageUrl,
      leadId: leadId!,
    });

    return NextResponse.json(
      {
        meeting: {
          id: meetingId,
          title: `${meetingType.name} — ${d.fullName.trim()}`,
          startTime: d.startIso,
          endTime: endIso,
          timezone: d.timezone,
          locationType: meetingType.location_type,
          locationValue: locationStr,
          manageToken,
          manageUrl,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Booking error:", err);
    return NextResponse.json({ error: "Failed to create booking" }, { status: 500 });
  }
}
