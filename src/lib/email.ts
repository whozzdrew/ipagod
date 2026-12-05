import crypto from "crypto";
import { getDb } from "./db";
import { generateIcsContent } from "./ics";

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  templateName: string;
  meetingId?: string | null;
  leadId?: string | null;
  icsAttachment?: {
    filename: string;
    content: string;
  };
}

export async function sendTransactionalEmail(input: SendEmailInput): Promise<{
  status: "sent" | "skipped_no_api_key" | "failed";
  providerId?: string;
  error?: string;
}> {
  const db = getDb();
  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail =
    process.env.RESEND_FROM_EMAIL || "Atelier Studio <onboarding@resend.dev>";

  const logId = crypto.randomUUID();

  if (!apiKey) {
    db.prepare(
      `INSERT INTO email_notifications (id, recipient_email, subject, template_name, status, error_message, meeting_id, lead_id)
       VALUES (?, ?, ?, ?, 'skipped_no_api_key', ?, ?, ?)`
    ).run(
      logId,
      input.to,
      input.subject,
      input.templateName,
      "RESEND_API_KEY not configured",
      input.meetingId || null,
      input.leadId || null
    );
    return { status: "skipped_no_api_key", error: "RESEND_API_KEY not configured" };
  }

  try {
    const payload: Record<string, unknown> = {
      from: fromEmail,
      to: [input.to],
      subject: input.subject,
      html: input.html,
    };

    if (input.icsAttachment) {
      payload.attachments = [
        {
          filename: input.icsAttachment.filename,
          content: Buffer.from(input.icsAttachment.content, "utf8").toString(
            "base64"
          ),
        },
      ];
    }

    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      const errMsg = data?.message || `Resend HTTP ${res.status}`;
      db.prepare(
        `INSERT INTO email_notifications (id, recipient_email, subject, template_name, status, error_message, meeting_id, lead_id)
         VALUES (?, ?, ?, ?, 'failed', ?, ?, ?)`
      ).run(
        logId,
        input.to,
        input.subject,
        input.templateName,
        errMsg,
        input.meetingId || null,
        input.leadId || null
      );
      return { status: "failed", error: errMsg };
    }

    db.prepare(
      `INSERT INTO email_notifications (id, recipient_email, subject, template_name, status, provider_id, meeting_id, lead_id)
       VALUES (?, ?, ?, ?, 'sent', ?, ?, ?)`
    ).run(
      logId,
      input.to,
      input.subject,
      input.templateName,
      data.id || null,
      input.meetingId || null,
      input.leadId || null
    );
    return { status: "sent", providerId: data.id };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown email error";
    db.prepare(
      `INSERT INTO email_notifications (id, recipient_email, subject, template_name, status, error_message, meeting_id, lead_id)
       VALUES (?, ?, ?, ?, 'failed', ?, ?, ?)`
    ).run(
      logId,
      input.to,
      input.subject,
      input.templateName,
      msg,
      input.meetingId || null,
      input.leadId || null
    );
    return { status: "failed", error: msg };
  }
}

export function buildBrandedEmailHtml(params: {
  agencyName: string;
  accentColor: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
}) {
  return `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#f8fafc; padding:32px 16px; color:#0f172a;">
    <div style="max-width:560px; margin:0 auto; background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; overflow:hidden;">
      <div style="padding:20px 24px; border-bottom:1px solid #e2e8f0; display:flex; align-items:center;">
        <span style="font-weight:600; font-size:15px; color:#0f172a;">${params.agencyName}</span>
      </div>
      <div style="padding:28px 24px;">
        <h1 style="margin:0 0 12px 0; font-size:20px; font-weight:600; color:#0f172a;">${params.heading}</h1>
        <div style="font-size:14px; line-height:1.6; color:#334155;">
          ${params.bodyHtml}
        </div>
        ${
          params.ctaLabel && params.ctaUrl
            ? `<div style="margin-top:24px;">
                <a href="${params.ctaUrl}" style="display:inline-block; background:${params.accentColor}; color:#ffffff; text-decoration:none; padding:10px 18px; border-radius:6px; font-size:14px; font-weight:500;">${params.ctaLabel}</a>
              </div>`
            : ""
        }
      </div>
      <div style="padding:16px 24px; background:#f8fafc; border-top:1px solid #e2e8f0; font-size:12px; color:#64748b;">
        Sent by ${params.agencyName}
      </div>
    </div>
  </div>`;
}

export async function sendBookingConfirmationEmails(params: {
  meetingId: string;
  title: string;
  clientName: string;
  clientEmail: string;
  startTime: string;
  endTime: string;
  timezone: string;
  location: string;
  manageUrl: string;
  leadId?: string | null;
}) {
  const db = getDb();
  const settings = db.prepare("SELECT * FROM agency_settings LIMIT 1").get() as {
    agency_name: string;
    accent_color: string;
    contact_email: string;
  };

  const formattedDate = new Intl.DateTimeFormat("en-US", {
    timeZone: params.timezone,
    dateStyle: "full",
    timeStyle: "short",
  }).format(new Date(params.startTime));

  const ics = generateIcsContent({
    uid: params.meetingId,
    title: params.title,
    description: `Scheduled via ${settings.agency_name}. Manage: ${params.manageUrl}`,
    location: params.location,
    startIso: params.startTime,
    endIso: params.endTime,
    organizerName: settings.agency_name,
    organizerEmail: settings.contact_email,
    attendeeName: params.clientName,
    attendeeEmail: params.clientEmail,
    method: "REQUEST",
  });

  await sendTransactionalEmail({
    to: params.clientEmail,
    subject: `Confirmed: ${params.title}`,
    templateName: "booking_confirmation",
    meetingId: params.meetingId,
    leadId: params.leadId,
    icsAttachment: { filename: "invite.ics", content: ics },
    html: buildBrandedEmailHtml({
      agencyName: settings.agency_name,
      accentColor: settings.accent_color,
      heading: "Your meeting is confirmed",
      bodyHtml: `
        <p>Hi ${params.clientName},</p>
        <p>Your <strong>${params.title}</strong> is scheduled for:</p>
        <p style="background:#f1f5f9; padding:12px 14px; border-radius:6px; font-weight:500;">
          ${formattedDate} (${params.timezone})<br/>
          Location: ${params.location}
        </p>
        <p>Need to make changes? You can reschedule or cancel anytime using the link below.</p>
      `,
      ctaLabel: "Manage Booking",
      ctaUrl: params.manageUrl,
    }),
  });

  // Notify agency
  await sendTransactionalEmail({
    to: settings.contact_email,
    subject: `New Booking: ${params.clientName} — ${params.title}`,
    templateName: "new_lead_notification",
    meetingId: params.meetingId,
    leadId: params.leadId,
    html: buildBrandedEmailHtml({
      agencyName: settings.agency_name,
      accentColor: settings.accent_color,
      heading: "New client booking received",
      bodyHtml: `
        <p><strong>${params.clientName}</strong> (${params.clientEmail}) booked <strong>${params.title}</strong>.</p>
        <p><strong>Time:</strong> ${formattedDate} (${params.timezone})</p>
      `,
    }),
  });
}
