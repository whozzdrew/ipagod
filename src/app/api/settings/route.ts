import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { isGoogleCalendarConfigured } from "@/lib/google-calendar";
import { hashPassword, verifyPassword } from "@/lib/auth-crypto";

export async function GET() {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const db = getDb();
  const settings = db.prepare("SELECT * FROM agency_settings LIMIT 1").get();
  const googleIntegration = db
    .prepare(
      "SELECT id, is_connected, external_email, updated_at FROM integrations WHERE provider = 'google_calendar' LIMIT 1"
    )
    .get();
  const emailLogs = db
    .prepare(
      "SELECT * FROM email_notifications ORDER BY sent_at DESC LIMIT 20"
    )
    .all();

  return NextResponse.json({
    settings,
    integrations: {
      googleCalendar: {
        configured: isGoogleCalendarConfigured(),
        connected: Boolean(
          (googleIntegration as { is_connected?: number } | undefined)?.is_connected
        ),
        externalEmail:
          (googleIntegration as { external_email?: string } | undefined)
            ?.external_email || null,
      },
      resend: {
        configured: Boolean(process.env.RESEND_API_KEY),
      },
    },
    emailLogs,
  });
}

export async function PUT(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  const body = await req.json();
  const db = getDb();

  if (body.action === "change_password") {
    const user = db
      .prepare("SELECT id, password_hash FROM users WHERE id = ?")
      .get(auth.user.id) as { id: string; password_hash: string };
    if (!verifyPassword(body.current_password || "", user.password_hash)) {
      return NextResponse.json(
        { error: "Current password is incorrect" },
        { status: 400 }
      );
    }
    if (!body.new_password || String(body.new_password).length < 8) {
      return NextResponse.json(
        { error: "New password must be at least 8 characters" },
        { status: 400 }
      );
    }
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(
      hashPassword(body.new_password),
      auth.user.id
    );
    return NextResponse.json({ ok: true });
  }

  db.prepare(
    `UPDATE agency_settings
     SET agency_name = COALESCE(?, agency_name),
         logo_url = COALESCE(?, logo_url),
         primary_color = COALESCE(?, primary_color),
         accent_color = COALESCE(?, accent_color),
         contact_email = COALESCE(?, contact_email),
         contact_phone = COALESCE(?, contact_phone),
         website_url = COALESCE(?, website_url),
         timezone = COALESCE(?, timezone),
         booking_page_headline = COALESCE(?, booking_page_headline),
         booking_page_description = COALESCE(?, booking_page_description),
         updated_at = datetime('now')`
  ).run(
    body.agency_name ?? null,
    body.logo_url ?? null,
    body.primary_color ?? null,
    body.accent_color ?? null,
    body.contact_email ?? null,
    body.contact_phone ?? null,
    body.website_url ?? null,
    body.timezone ?? null,
    body.booking_page_headline ?? null,
    body.booking_page_description ?? null
  );

  const settings = db.prepare("SELECT * FROM agency_settings LIMIT 1").get();
  return NextResponse.json({ settings });
}
