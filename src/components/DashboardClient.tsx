"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Copy, Calendar, ArrowUpRight, Clock } from "lucide-react";
import { useToast } from "./ToastProvider";
import { useI18n } from "@/lib/i18n";

interface DashboardData {
  stats: {
    totalLeads: number;
    upcomingMeetings: number;
    completedMeetings: number;
    canceledMeetings: number;
    newInquiries: number;
    conversionRate: number;
    activeClients: number;
    pendingProposals: number;
    revenueGenerated: number;
    openTasks: number;
  };
  upcomingMeetings: Array<{
    id: string;
    title: string;
    client_name: string;
    company: string | null;
    start_time: string;
    location_type: string;
  }>;
  recentLeads: Array<{
    id: string;
    full_name: string;
    company: string | null;
    email: string;
    stage: string;
    estimated_budget: number | null;
  }>;
  recentActivities: Array<{
    id: string;
    summary: string;
    actor_name: string | null;
    created_at: string;
  }>;
  stripe?: {
    connected: boolean;
    accountName: string | null;
    currency: string;
    availableBalance: number;
    pendingBalance: number;
    grossRevenue: number;
    recentCharges: Array<{
      id: string;
      amount: number;
      currency: string;
      description: string | null;
      customerEmail: string | null;
      created: number;
      status: string;
    }>;
  };
}

export function DashboardClient({ userName }: { userName: string }) {
  const { toast } = useToast();
  const { t } = useI18n();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/dashboard")
      .then((r) => r.json())
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  function copyBookingLink() {
    navigator.clipboard.writeText(`${window.location.origin}/book`);
    toast("Booking link copied");
  }

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="h-7 w-40 rounded bg-black/[0.05] dark:bg-white/[0.06]" />
        <div className="h-24 rounded-[10px] bg-black/[0.04] dark:bg-white/[0.05]" />
      </div>
    );
  }

  const s = data.stats;
  const metrics = [
    { label: t("metric_leads"), value: s.totalLeads },
    { label: t("metric_upcoming"), value: s.upcomingMeetings },
    { label: t("metric_conversion"), value: `${s.conversionRate}%` },
    { label: t("metric_clients"), value: s.activeClients },
    {
      label: data.stripe?.connected ? t("metric_stripe_revenue") : t("metric_revenue"),
      value: `$${s.revenueGenerated.toLocaleString()}`,
      sub: data.stripe?.connected
        ? `Available: $${data.stripe.availableBalance.toLocaleString()}`
        : "Connect Stripe →",
      href: "/settings",
    },
  ];

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">
            {t("overview_title")}
          </h1>
          <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
            {userName && userName !== "Owner" ? `${userName.split(" ")[0]} · ` : ""}{t("overview_subtitle")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button onClick={copyBookingLink} className="mac-btn-secondary">
            <Copy className="h-3.5 w-3.5 text-[#6e6e73]" />
            {t("btn_booking_link")}
          </button>
          <Link href="/meetings" className="mac-btn-secondary">
            <Calendar className="h-3.5 w-3.5 text-[#6e6e73]" />
            {t("btn_schedule")}
          </Link>
          <Link href="/leads" className="mac-btn-primary">
            <Plus className="h-3.5 w-3.5" />
            {t("btn_new_lead")}
          </Link>
        </div>
      </div>

      {/* Unified Metric Strip */}
      <div className="mac-group overflow-hidden">
        <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-black/[0.06] dark:divide-white/[0.07]">
          {metrics.map((m) => (
            <div key={m.label} className="px-5 py-4">
              <p className="text-[11px] font-medium text-[#6e6e73] dark:text-[#98989d]">
                {m.label}
              </p>
              <p className="text-[22px] font-semibold tracking-[-0.02em] tabular-nums mt-1">
                {m.value}
              </p>
              {"sub" in m && m.sub && (
                <Link
                  href={m.href || "/settings"}
                  className="inline-block mt-0.5 text-[11px] text-[#007aff] dark:text-[#0a84ff] hover:underline"
                >
                  {m.sub}
                </Link>
              )}
            </div>
          ))}
        </div>
        <div className="px-5 py-2.5 bg-[#fafafa] dark:bg-white/[0.02] border-t border-black/[0.06] dark:border-white/[0.07] flex flex-wrap items-center gap-x-6 gap-y-1 text-[12px] text-[#6e6e73] dark:text-[#98989d] tabular-nums">
          <span>Completed: <strong className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">{s.completedMeetings}</strong></span>
          <span>Canceled: <strong className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">{s.canceledMeetings}</strong></span>
          <span>New inquiries: <strong className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">{s.newInquiries}</strong></span>
          <span>Proposals: <strong className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">{s.pendingProposals}</strong></span>
          <span>Open tasks: <strong className="font-medium text-[#1d1d1f] dark:text-[#f5f5f7]">{s.openTasks}</strong></span>
        </div>
      </div>

      {/* Two-Column Schedule & Leads */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="mac-group p-5">
          <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.07]">
            <h2 className="text-[14px] font-semibold">Upcoming Meetings</h2>
            <Link
              href="/meetings"
              className="text-[12px] text-[#007aff] dark:text-[#0a84ff] hover:underline inline-flex items-center gap-0.5"
            >
              Calendar <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>

          {data.upcomingMeetings.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
                No upcoming meetings scheduled.
              </p>
              <Link
                href="/meetings"
                className="inline-block mt-2 text-[12px] text-[#007aff] dark:text-[#0a84ff] hover:underline"
              >
                Schedule a call
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {data.upcomingMeetings.map((m) => (
                <Link
                  key={m.id}
                  href="/meetings"
                  className="py-3 flex items-center justify-between gap-3 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] -mx-2 px-2 rounded-[7px] transition"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium truncate">{m.title}</p>
                    <p className="text-[12px] text-[#6e6e73] dark:text-[#98989d] flex items-center gap-1.5 mt-0.5">
                      <Clock className="h-3 w-3" />
                      {new Date(m.start_time).toLocaleString(undefined, {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {m.company ? ` · ${m.company}` : ""}
                    </p>
                  </div>
                  <span className="text-[11px] text-[#6e6e73] shrink-0">
                    {m.location_type.replace("_", " ")}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section className="mac-group p-5">
          <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.07]">
            <h2 className="text-[14px] font-semibold">Recent Leads</h2>
            <Link
              href="/leads"
              className="text-[12px] text-[#007aff] dark:text-[#0a84ff] hover:underline inline-flex items-center gap-0.5"
            >
              Pipeline <ArrowUpRight className="h-3 w-3" />
            </Link>
          </div>

          {data.recentLeads.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
                No leads yet.
              </p>
              <Link
                href="/leads"
                className="inline-block mt-2 text-[12px] text-[#007aff] dark:text-[#0a84ff] hover:underline"
              >
                Add your first lead
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {data.recentLeads.map((l) => (
                <Link
                  key={l.id}
                  href={`/leads?highlight=${l.id}`}
                  className="py-3 flex items-center justify-between gap-3 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] -mx-2 px-2 rounded-[7px] transition"
                >
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium truncate">{l.full_name}</p>
                    <p className="text-[12px] text-[#6e6e73] dark:text-[#98989d] truncate">
                      {l.company || l.email}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08]">
                      {l.stage}
                    </span>
                    {l.estimated_budget ? (
                      <p className="text-[11px] text-[#6e6e73] tabular-nums mt-0.5">
                        ${l.estimated_budget.toLocaleString()}
                      </p>
                    ) : null}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Stripe Recent Payments (when connected) */}
      {data.stripe?.connected && (
        <section className="mac-group p-5">
          <div className="flex items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.07]">
            <div>
              <h2 className="text-[14px] font-semibold">
                Stripe Revenue · {data.stripe.accountName || "Connected Account"}
              </h2>
              <p className="text-[12px] text-[#6e6e73] dark:text-[#98989d] tabular-nums">
                Available: ${data.stripe.availableBalance.toLocaleString()} {data.stripe.currency} · Pending: ${data.stripe.pendingBalance.toLocaleString()} {data.stripe.currency}
              </p>
            </div>
            <Link
              href="/settings"
              className="text-[12px] text-[#007aff] dark:text-[#0a84ff] hover:underline"
            >
              Manage
            </Link>
          </div>

          {data.stripe.recentCharges.length === 0 ? (
            <p className="py-6 text-center text-[13px] text-[#86868b]">
              No recent Stripe charges found.
            </p>
          ) : (
            <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {data.stripe.recentCharges.map((ch) => (
                <div
                  key={ch.id}
                  className="py-2.5 flex items-center justify-between gap-4 text-[13px]"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">
                      {ch.description || ch.customerEmail || ch.id}
                    </p>
                    <p className="text-[11px] text-[#86868b]">
                      {new Date(ch.created * 1000).toLocaleDateString()} · {ch.status}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums shrink-0">
                    ${ch.amount.toLocaleString()} {ch.currency}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Activity */}
      <section className="mac-group p-5">
        <div className="pb-3 border-b border-black/[0.06] dark:border-white/[0.07]">
          <h2 className="text-[14px] font-semibold">Recent Activity</h2>
        </div>
        {data.recentActivities.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-[#86868b]">
            Activity will appear here as you manage leads, meetings, and clients.
          </p>
        ) : (
          <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            {data.recentActivities.map((a) => (
              <div
                key={a.id}
                className="py-2.5 flex items-center justify-between gap-4 text-[13px]"
              >
                <span className="truncate">{a.summary}</span>
                <span className="text-[12px] text-[#86868b] shrink-0 tabular-nums">
                  {a.actor_name || "System"} ·{" "}
                  {new Date(a.created_at).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
