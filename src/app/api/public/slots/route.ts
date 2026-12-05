import { NextResponse } from "next/server";
import { getAvailableSlots, zonedWallTimeToUtc } from "@/lib/scheduling";
import { getGoogleBusyIntervals } from "@/lib/google-calendar";
import { getDb } from "@/lib/db";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const date = searchParams.get("date");
  const meetingTypeId = searchParams.get("meetingTypeId");
  const clientTimezone = searchParams.get("timezone") || undefined;
  const excludeMeetingId = searchParams.get("excludeMeetingId") || undefined;

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !meetingTypeId) {
    return NextResponse.json(
      { error: "Valid date (YYYY-MM-DD) and meetingTypeId are required" },
      { status: 400 }
    );
  }

  const db = getDb();
  const settings = db.prepare("SELECT timezone FROM agency_settings LIMIT 1").get() as
    | { timezone: string }
    | undefined;
  const agencyTz = settings?.timezone || "America/New_York";

  const dayStart = zonedWallTimeToUtc(date, "00:00", agencyTz).toISOString();
  const dayEnd = zonedWallTimeToUtc(date, "23:59", agencyTz).toISOString();
  const externalBusy = await getGoogleBusyIntervals(dayStart, dayEnd);

  const result = getAvailableSlots({
    date,
    meetingTypeId,
    clientTimezone,
    excludeMeetingId,
    externalBusy,
  });

  return NextResponse.json(result);
}
