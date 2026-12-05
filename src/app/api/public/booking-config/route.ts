import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export async function GET() {
  const db = getDb();
  const settings = db
    .prepare(
      `SELECT agency_name, logo_url, primary_color, accent_color, contact_email,
              website_url, timezone, slot_interval_minutes, min_notice_hours,
              max_days_advance, booking_page_headline, booking_page_description
       FROM agency_settings LIMIT 1`
    )
    .get();

  const meetingTypes = db
    .prepare(
      `SELECT id, slug, name, description, duration_minutes, location_type, color
       FROM meeting_types WHERE is_active = 1 ORDER BY sort_order ASC, name ASC`
    )
    .all();

  const questions = db
    .prepare(
      `SELECT id, meeting_type_id, label, field_key, field_type, options_json, is_required, sort_order
       FROM booking_questions ORDER BY sort_order ASC`
    )
    .all();

  const availability = db
    .prepare(
      `SELECT day_of_week, is_enabled, start_time, end_time
       FROM availability WHERE user_id IS NULL ORDER BY day_of_week ASC`
    )
    .all();

  return NextResponse.json({
    settings,
    meetingTypes,
    questions,
    availability,
  });
}
