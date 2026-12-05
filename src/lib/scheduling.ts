import { getDb } from "./db";
import type { AgencySettings, MeetingType } from "./types";

export interface TimeSlot {
  startIso: string;
  endIso: string;
  labelClient: string;
  labelAgency: string;
}

/**
 * Converts a wall-clock date (YYYY-MM-DD) + time (HH:MM) in a specific IANA timezone
 * into a UTC Date object using Intl.DateTimeFormat offset calculation.
 */
export function zonedWallTimeToUtc(
  dateStr: string,
  timeStr: string,
  timeZone: string
): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  const [hour, minute] = timeStr.split(":").map(Number);

  // Initial UTC guess
  const utcGuess = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));

  // Find what wall-clock time utcGuess corresponds to in timeZone
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(utcGuess);

  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== "literal") {
      map[p.type] = Number(p.value);
    }
  }
  const tzHour = map.hour === 24 ? 0 : map.hour;
  const asUtc = Date.UTC(
    map.year,
    map.month - 1,
    map.day,
    tzHour,
    map.minute,
    map.second,
    0
  );
  const offsetMs = asUtc - utcGuess.getTime();
  return new Date(utcGuess.getTime() - offsetMs);
}

export function formatTimeInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(iso));
}

export function getDayOfWeekInZone(dateStr: string, timeZone: string): number {
  const noonUtc = zonedWallTimeToUtc(dateStr, "12:00", timeZone);
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
  }).format(noonUtc);
  const map: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };
  return map[weekday] ?? 0;
}

export function getAvailableSlots(params: {
  date: string; // YYYY-MM-DD in agency timezone
  meetingTypeId: string;
  clientTimezone?: string;
  userId?: string | null;
  excludeMeetingId?: string;
  externalBusy?: Array<{ start: string; end: string }>;
  now?: Date;
}): {
  slots: TimeSlot[];
  agencyTimezone: string;
  clientTimezone: string;
  reason?: string;
} {
  const db = getDb();
  const now = params.now || new Date();

  const settings = db
    .prepare("SELECT * FROM agency_settings LIMIT 1")
    .get() as AgencySettings | undefined;

  const agencyTimezone = settings?.timezone || "America/New_York";
  const clientTimezone = params.clientTimezone || agencyTimezone;
  const intervalMin = settings?.slot_interval_minutes || 30;
  const minNoticeHours = settings?.min_notice_hours ?? 2;
  const maxDaysAdvance = settings?.max_days_advance ?? 60;

  const meetingType = db
    .prepare("SELECT * FROM meeting_types WHERE id = ? AND is_active = 1")
    .get(params.meetingTypeId) as MeetingType | undefined;

  if (!meetingType) {
    return {
      slots: [],
      agencyTimezone,
      clientTimezone,
      reason: "Meeting type not found or inactive",
    };
  }

  // Check max_days_advance
  const requestedDayStart = zonedWallTimeToUtc(params.date, "00:00", agencyTimezone);
  const maxAllowedMs = now.getTime() + maxDaysAdvance * 86400000;
  if (requestedDayStart.getTime() > maxAllowedMs) {
    return {
      slots: [],
      agencyTimezone,
      clientTimezone,
      reason: `Cannot book more than ${maxDaysAdvance} days in advance`,
    };
  }

  // Check availability_exceptions for this date (user-specific or global)
  const exception = db
    .prepare(
      `SELECT * FROM availability_exceptions
       WHERE date = ? AND (user_id = ? OR user_id IS NULL)
       ORDER BY CASE WHEN user_id IS NOT NULL THEN 0 ELSE 1 END
       LIMIT 1`
    )
    .get(params.date, params.userId || null) as
    | {
        is_available: number;
        start_time: string | null;
        end_time: string | null;
        reason: string | null;
      }
    | undefined;

  let windowStartStr: string;
  let windowEndStr: string;

  if (exception) {
    if (!exception.is_available || !exception.start_time || !exception.end_time) {
      return {
        slots: [],
        agencyTimezone,
        clientTimezone,
        reason: exception.reason || "Unavailable on this date",
      };
    }
    windowStartStr = exception.start_time;
    windowEndStr = exception.end_time;
  } else {
    const dow = getDayOfWeekInZone(params.date, agencyTimezone);
    const avail = db
      .prepare(
        `SELECT * FROM availability
         WHERE day_of_week = ? AND (user_id = ? OR user_id IS NULL)
         ORDER BY CASE WHEN user_id IS NOT NULL THEN 0 ELSE 1 END
         LIMIT 1`
      )
      .get(dow, params.userId || null) as
      | { is_enabled: number; start_time: string; end_time: string }
      | undefined;

    if (!avail || !avail.is_enabled) {
      return {
        slots: [],
        agencyTimezone,
        clientTimezone,
        reason: "No availability configured for this weekday",
      };
    }
    windowStartStr = avail.start_time;
    windowEndStr = avail.end_time;
  }

  const windowStart = zonedWallTimeToUtc(params.date, windowStartStr, agencyTimezone);
  const windowEnd = zonedWallTimeToUtc(params.date, windowEndStr, agencyTimezone);

  const durationMs = meetingType.duration_minutes * 60000;
  const intervalMs = intervalMin * 60000;
  const bufferBeforeMs = (meetingType.buffer_before_minutes || 0) * 60000;
  const bufferAfterMs = (meetingType.buffer_after_minutes || 0) * 60000;
  const minNoticeMs = now.getTime() + minNoticeHours * 3600000;

  // Fetch existing active meetings overlapping this day window
  const dayQueryStart = new Date(windowStart.getTime() - 12 * 3600000).toISOString();
  const dayQueryEnd = new Date(windowEnd.getTime() + 12 * 3600000).toISOString();

  const existingMeetings = db
    .prepare(
      `SELECT id, start_time, end_time FROM meetings
       WHERE status IN ('scheduled', 'rescheduled')
       AND start_time < ? AND end_time > ?`
    )
    .all(dayQueryEnd, dayQueryStart) as Array<{
    id: string;
    start_time: string;
    end_time: string;
  }>;

  const busyIntervals: Array<{ startMs: number; endMs: number }> = existingMeetings
    .filter((m) => m.id !== params.excludeMeetingId)
    .map((m) => ({
      startMs: new Date(m.start_time).getTime(),
      endMs: new Date(m.end_time).getTime(),
    }));

  if (params.externalBusy) {
    for (const b of params.externalBusy) {
      busyIntervals.push({
        startMs: new Date(b.start).getTime(),
        endMs: new Date(b.end).getTime(),
      });
    }
  }

  const slots: TimeSlot[] = [];
  for (
    let cursor = windowStart.getTime();
    cursor + durationMs <= windowEnd.getTime();
    cursor += intervalMs
  ) {
    if (cursor < minNoticeMs) continue;

    const slotStartWithBuffer = cursor - bufferBeforeMs;
    const slotEndWithBuffer = cursor + durationMs + bufferAfterMs;

    const hasConflict = busyIntervals.some(
      (b) => slotStartWithBuffer < b.endMs && slotEndWithBuffer > b.startMs
    );
    if (hasConflict) continue;

    const startIso = new Date(cursor).toISOString();
    const endIso = new Date(cursor + durationMs).toISOString();

    slots.push({
      startIso,
      endIso,
      labelClient: formatTimeInZone(startIso, clientTimezone),
      labelAgency: formatTimeInZone(startIso, agencyTimezone),
    });
  }

  return { slots, agencyTimezone, clientTimezone };
}

export function hasSlotConflict(params: {
  startIso: string;
  endIso: string;
  bufferBeforeMinutes?: number;
  bufferAfterMinutes?: number;
  excludeMeetingId?: string;
}): boolean {
  const db = getDb();
  const startMs =
    new Date(params.startIso).getTime() - (params.bufferBeforeMinutes || 0) * 60000;
  const endMs =
    new Date(params.endIso).getTime() + (params.bufferAfterMinutes || 0) * 60000;

  const rows = db
    .prepare(
      `SELECT id, start_time, end_time FROM meetings
       WHERE status IN ('scheduled', 'rescheduled')`
    )
    .all() as Array<{ id: string; start_time: string; end_time: string }>;

  return rows.some((r) => {
    if (r.id === params.excludeMeetingId) return false;
    const rStart = new Date(r.start_time).getTime();
    const rEnd = new Date(r.end_time).getTime();
    return startMs < rEnd && endMs > rStart;
  });
}
