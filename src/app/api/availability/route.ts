import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { logActivity } from "@/lib/activity";

export async function GET(req: Request) {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get("userId") || null;
  const db = getDb();

  const weekly = db
    .prepare(
      `SELECT * FROM availability
       WHERE ${userId ? "user_id = ?" : "user_id IS NULL"}
       ORDER BY day_of_week ASC`
    )
    .all(...(userId ? [userId] : []));

  const exceptions = db
    .prepare(
      `SELECT * FROM availability_exceptions
       WHERE ${userId ? "user_id = ?" : "user_id IS NULL"}
       ORDER BY date ASC`
    )
    .all(...(userId ? [userId] : []));

  const settings = db
    .prepare(
      `SELECT timezone, slot_interval_minutes, min_notice_hours, max_days_advance, default_meeting_duration
       FROM agency_settings LIMIT 1`
    )
    .get();

  return NextResponse.json({ weekly, exceptions, settings });
}

export async function PUT(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales"]);
  if ("error" in auth) return auth.error;

  const body = await req.json();
  const db = getDb();
  const userId = body.userId || null;

  const tx = db.transaction(() => {
    if (Array.isArray(body.weekly)) {
      if (userId) {
        db.prepare("DELETE FROM availability WHERE user_id = ?").run(userId);
      } else {
        db.prepare("DELETE FROM availability WHERE user_id IS NULL").run();
      }
      const ins = db.prepare(
        `INSERT INTO availability (id, user_id, day_of_week, is_enabled, start_time, end_time)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const row of body.weekly) {
        ins.run(
          crypto.randomUUID(),
          userId,
          Number(row.day_of_week),
          row.is_enabled ? 1 : 0,
          row.start_time || "09:00",
          row.end_time || "17:00"
        );
      }
    }

    if (body.settings && !userId) {
      const s = body.settings;
      db.prepare(
        `UPDATE agency_settings
         SET timezone = COALESCE(?, timezone),
             slot_interval_minutes = COALESCE(?, slot_interval_minutes),
             min_notice_hours = COALESCE(?, min_notice_hours),
             max_days_advance = COALESCE(?, max_days_advance),
             default_meeting_duration = COALESCE(?, default_meeting_duration),
             updated_at = datetime('now')`
      ).run(
        s.timezone || null,
        s.slot_interval_minutes ? Number(s.slot_interval_minutes) : null,
        s.min_notice_hours !== undefined ? Number(s.min_notice_hours) : null,
        s.max_days_advance !== undefined ? Number(s.max_days_advance) : null,
        s.default_meeting_duration ? Number(s.default_meeting_duration) : null
      );
    }
  });

  tx();
  logActivity({
    entityType: "settings",
    entityId: userId || "agency",
    actorId: auth.user.id,
    action: "availability_updated",
    summary: "Updated scheduling availability & booking rules",
  });

  return NextResponse.json({ ok: true });
}

export async function POST(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales"]);
  if ("error" in auth) return auth.error;

  const body = await req.json();
  if (!body.date) {
    return NextResponse.json({ error: "Date is required" }, { status: 400 });
  }

  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO availability_exceptions (id, user_id, date, is_available, start_time, end_time, reason)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    body.userId || null,
    body.date,
    body.is_available ? 1 : 0,
    body.is_available ? body.start_time || "09:00" : null,
    body.is_available ? body.end_time || "17:00" : null,
    body.reason || null
  );

  const exception = db
    .prepare("SELECT * FROM availability_exceptions WHERE id = ?")
    .get(id);
  return NextResponse.json({ exception }, { status: 201 });
}

export async function DELETE(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales"]);
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Exception id required" }, { status: 400 });
  }
  const db = getDb();
  db.prepare("DELETE FROM availability_exceptions WHERE id = ?").run(id);
  return NextResponse.json({ ok: true });
}
