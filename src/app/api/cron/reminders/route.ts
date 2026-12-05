import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { buildBrandedEmailHtml, sendTransactionalEmail } from "@/lib/email";

export async function POST(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const authHeader = req.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const db = getDb();
  const settings = db.prepare("SELECT * FROM agency_settings LIMIT 1").get() as {
    agency_name: string;
    accent_color: string;
  };

  const now = Date.now();
  const in24h = new Date(now + 24 * 3600000).toISOString();
  const in1h = new Date(now + 1 * 3600000).toISOString();
  const nowIso = new Date(now).toISOString();

  const upcoming = db
    .prepare(
      `SELECT * FROM meetings
       WHERE status IN ('scheduled', 'rescheduled')
       AND start_time > ? AND start_time <= ?`
    )
    .all(nowIso, in24h) as Array<{
    id: string;
    title: string;
    client_name: string;
    client_email: string;
    lead_id: string | null;
    start_time: string;
    timezone: string;
    location_value: string | null;
  }>;

  let sentCount = 0;
  for (const m of upcoming) {
    const templateName = m.start_time <= in1h ? "reminder_1h" : "reminder_24h";
    const alreadySent = db
      .prepare(
        "SELECT id FROM email_notifications WHERE meeting_id = ? AND template_name = ?"
      )
      .get(m.id, templateName);
    if (alreadySent) continue;

    await sendTransactionalEmail({
      to: m.client_email,
      subject: `Reminder: ${m.title}`,
      templateName,
      meetingId: m.id,
      leadId: m.lead_id,
      html: buildBrandedEmailHtml({
        agencyName: settings.agency_name,
        accentColor: settings.accent_color,
        heading:
          templateName === "reminder_1h"
            ? "Your meeting starts in 1 hour"
            : "Reminder: Meeting tomorrow",
        bodyHtml: `<p>Hi ${m.client_name},</p><p>Just a reminder about <strong>${m.title}</strong> at <strong>${new Intl.DateTimeFormat("en-US", { timeZone: m.timezone, dateStyle: "full", timeStyle: "short" }).format(new Date(m.start_time))}</strong>.</p><p>Location: ${m.location_value || "Video Call"}</p>`,
      }),
    });
    sentCount++;
  }

  return NextResponse.json({ checked: upcoming.length, remindersProcessed: sentCount });
}
