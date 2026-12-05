import { describe, expect, it, beforeAll } from "vitest";
import fs from "fs";
import path from "path";

process.env.DATABASE_PATH = path.join(process.cwd(), "data", "test-agency.db");

import { getDb } from "../db";
import { hashPassword, verifyPassword, signSessionToken, verifySessionToken } from "../auth-crypto";
import { getAvailableSlots, hasSlotConflict, zonedWallTimeToUtc } from "../scheduling";
import { generateIcsContent } from "../ics";

describe("Agency CRM & Scheduling Engine", () => {
  beforeAll(() => {
    if (fs.existsSync(process.env.DATABASE_PATH!)) {
      fs.unlinkSync(process.env.DATABASE_PATH!);
    }
    getDb();
  });

  it("hashes and verifies passwords and session tokens", () => {
    const hash = hashPassword("Secret123!");
    expect(verifyPassword("Secret123!", hash)).toBe(true);
    expect(verifyPassword("WrongPass", hash)).toBe(false);

    const token = signSessionToken({ userId: "u1", exp: Date.now() + 60000 });
    const verified = verifySessionToken(token);
    expect(verified?.userId).toBe("u1");
  });

  it("generates 30-minute slots and prevents double-booking", () => {
    const db = getDb();
    const mt = db
      .prepare("SELECT id, duration_minutes FROM meeting_types LIMIT 1")
      .get() as { id: string; duration_minutes: number };

    // Pick a future Monday
    const now = new Date();
    const future = new Date(now.getTime() + 7 * 86400000);
    while (future.getUTCDay() !== 1) {
      future.setUTCDate(future.getUTCDate() + 1);
    }
    const dateStr = future.toISOString().slice(0, 10);

    const res1 = getAvailableSlots({
      date: dateStr,
      meetingTypeId: mt.id,
      clientTimezone: "America/New_York",
      now,
    });

    expect(res1.slots.length).toBeGreaterThan(5);
    const firstSlot = res1.slots[0];

    // Insert a meeting at the first slot
    db.prepare(
      `INSERT INTO meetings (id, meeting_type_id, title, client_name, client_email, start_time, end_time, status, manage_token)
       VALUES ('test-m1', ?, 'Test Call', 'Test Client', 'test@example.com', ?, ?, 'scheduled', 'tok-123')`
    ).run(mt.id, firstSlot.startIso, firstSlot.endIso);

    expect(
      hasSlotConflict({ startIso: firstSlot.startIso, endIso: firstSlot.endIso })
    ).toBe(true);

    const res2 = getAvailableSlots({
      date: dateStr,
      meetingTypeId: mt.id,
      clientTimezone: "America/New_York",
      now,
    });

    expect(res2.slots.some((s) => s.startIso === firstSlot.startIso)).toBe(false);
  });

  it("converts zoned wall time to UTC accurately", () => {
    const utc = zonedWallTimeToUtc("2026-12-07", "09:00", "America/New_York");
    // EST in December is UTC-5, so 09:00 EST = 14:00 UTC
    expect(utc.getUTCHours()).toBe(14);
    expect(utc.getUTCMinutes()).toBe(0);
  });

  it("generates valid RFC 5545 .ics calendar invites", () => {
    const ics = generateIcsContent({
      uid: "m-1",
      title: "Discovery Call",
      description: "Project scope",
      location: "Google Meet",
      startIso: "2026-12-07T14:00:00.000Z",
      endIso: "2026-12-07T14:30:00.000Z",
      organizerName: "Atelier",
      organizerEmail: "hello@atelierstudio.dev",
      attendeeName: "Jane",
      attendeeEmail: "jane@example.com",
    });
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("SUMMARY:Discovery Call");
    expect(ics).toContain("END:VCALENDAR");
  });
});
