import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { LEAD_STAGES } from "@/lib/types";
import { fetchStripeRevenueSnapshot } from "@/lib/stripe";

export async function GET() {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const db = getDb();
  const nowIso = new Date().toISOString();

  const totalLeads = (
    db.prepare("SELECT COUNT(*) as c FROM leads").get() as { c: number }
  ).c;
  const newInquiries = (
    db
      .prepare("SELECT COUNT(*) as c FROM leads WHERE stage = 'New Lead'")
      .get() as { c: number }
  ).c;
  const wonLeads = (
    db.prepare("SELECT COUNT(*) as c FROM leads WHERE stage = 'Won'").get() as {
      c: number;
    }
  ).c;
  const pendingProposals = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM leads WHERE stage IN ('Proposal Sent', 'Negotiation')"
      )
      .get() as { c: number }
  ).c;

  const upcomingMeetingsCount = (
    db
      .prepare(
        "SELECT COUNT(*) as c FROM meetings WHERE status IN ('scheduled', 'rescheduled') AND start_time >= ?"
      )
      .get(nowIso) as { c: number }
  ).c;
  const completedMeetingsCount = (
    db
      .prepare("SELECT COUNT(*) as c FROM meetings WHERE status = 'completed'")
      .get() as { c: number }
  ).c;
  const canceledMeetingsCount = (
    db
      .prepare("SELECT COUNT(*) as c FROM meetings WHERE status = 'canceled'")
      .get() as { c: number }
  ).c;

  const activeClients = (
    db.prepare("SELECT COUNT(*) as c FROM clients").get() as { c: number }
  ).c;
  const revenueRow = db
    .prepare("SELECT COALESCE(SUM(contract_value), 0) as total FROM clients")
    .get() as { total: number };

  const conversionRate =
    totalLeads > 0 ? Math.round((wonLeads / totalLeads) * 1000) / 10 : 0;

  const upcomingMeetings = db
    .prepare(
      `SELECT m.*, mt.name as meeting_type_name, mt.color as meeting_type_color, u.name as assignee_name
       FROM meetings m
       LEFT JOIN meeting_types mt ON m.meeting_type_id = mt.id
       LEFT JOIN users u ON m.assigned_to = u.id
       WHERE m.status IN ('scheduled', 'rescheduled') AND m.start_time >= ?
       ORDER BY m.start_time ASC
       LIMIT 6`
    )
    .all(nowIso);

  const recentLeads = db
    .prepare(
      `SELECT l.*, u.name as assignee_name
       FROM leads l
       LEFT JOIN users u ON l.assigned_to = u.id
       ORDER BY l.created_at DESC
       LIMIT 6`
    )
    .all();

  const recentActivities = db
    .prepare(
      `SELECT a.*, u.name as actor_name
       FROM activities a
       LEFT JOIN users u ON a.actor_id = u.id
       ORDER BY a.created_at DESC
       LIMIT 10`
    )
    .all();

  // Weekly meeting overview (next 7 days + past 7 days grouped by date)
  const sevenDaysAgo = new Date(Date.now() - 6 * 86400000).toISOString();
  const sevenDaysAhead = new Date(Date.now() + 7 * 86400000).toISOString();
  const weekMeetingsRaw = db
    .prepare(
      `SELECT substr(start_time, 1, 10) as day, status, COUNT(*) as count
       FROM meetings
       WHERE start_time >= ? AND start_time <= ?
       GROUP BY substr(start_time, 1, 10), status
       ORDER BY day ASC`
    )
    .all(sevenDaysAgo, sevenDaysAhead) as Array<{
    day: string;
    status: string;
    count: number;
  }>;

  // Lead pipeline breakdown
  const stageCountsRaw = db
    .prepare("SELECT stage, COUNT(*) as count, COALESCE(SUM(estimated_budget), 0) as value FROM leads GROUP BY stage")
    .all() as Array<{ stage: string; count: number; value: number }>;

  const pipelineBreakdown = LEAD_STAGES.map((stage) => {
    const found = stageCountsRaw.find((s) => s.stage === stage);
    return {
      stage,
      count: found?.count || 0,
      value: found?.value || 0,
    };
  });

  const openTasksCount = (
    db.prepare("SELECT COUNT(*) as c FROM tasks WHERE status != 'Done'").get() as {
      c: number;
    }
  ).c;

  const stripe = await fetchStripeRevenueSnapshot();
  const displayRevenue = stripe.connected ? stripe.grossRevenue : revenueRow.total;

  return NextResponse.json({
    stats: {
      totalLeads,
      upcomingMeetings: upcomingMeetingsCount,
      completedMeetings: completedMeetingsCount,
      canceledMeetings: canceledMeetingsCount,
      newInquiries,
      conversionRate,
      activeClients,
      pendingProposals,
      revenueGenerated: displayRevenue,
      openTasks: openTasksCount,
    },
    stripe,
    upcomingMeetings,
    recentLeads,
    recentActivities,
    weekMeetings: weekMeetingsRaw,
    pipelineBreakdown,
  });
}
