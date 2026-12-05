"use client";

import React, { useEffect, useState } from "react";
import { Save, Calendar, Mail, CreditCard, CheckCircle2, AlertCircle } from "lucide-react";
import { useToast } from "./ToastProvider";
import type { AgencySettings } from "@/lib/types";

interface SettingsPayload {
  settings: AgencySettings;
  integrations: {
    googleCalendar: {
      configured: boolean;
      connected: boolean;
      externalEmail: string | null;
    };
    resend: {
      configured: boolean;
    };
  };
  emailLogs: Array<{
    id: string;
    recipient_email: string;
    subject: string;
    template_name: string;
    status: string;
    sent_at: string;
  }>;
}

export function SettingsClient() {
  const { toast } = useToast();
  const [data, setData] = useState<SettingsPayload | null>(null);
  const [form, setForm] = useState<Partial<AgencySettings>>({});
  const [stripeKey, setStripeKey] = useState("");
  const [stripeConnecting, setStripeConnecting] = useState(false);
  const [stripeInfo, setStripeInfo] = useState<{
    connected: boolean;
    accountName: string | null;
    currency: string;
    availableBalance: number;
    pendingBalance: number;
    grossRevenue: number;
    error?: string;
  } | null>(null);

  async function loadSettings() {
    const [res, sRes] = await Promise.all([
      fetch("/api/settings"),
      fetch("/api/integrations/stripe"),
    ]);
    if (res.ok) {
      const d = await res.json();
      setData(d);
      setForm(d.settings);
    }
    if (sRes.ok) {
      setStripeInfo(await sRes.json());
    }
  }

  useEffect(() => {
    loadSettings();
  }, []);

  async function saveBranding(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      toast("Settings saved");
      loadSettings();
    } else {
      toast("Failed to save settings", "error");
    }
  }

  async function disconnectGoogle() {
    const res = await fetch("/api/integrations/google/disconnect", { method: "POST" });
    if (res.ok) {
      toast("Google Calendar disconnected");
      loadSettings();
    }
  }

  async function triggerReminders() {
    const res = await fetch("/api/cron/reminders", { method: "POST" });
    const d = await res.json();
    toast(`Checked ${d.checked} meetings (${d.remindersProcessed} reminders)`);
    loadSettings();
  }

  async function connectStripe(e: React.FormEvent) {
    e.preventDefault();
    setStripeConnecting(true);
    try {
      const res = await fetch("/api/integrations/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: stripeKey }),
      });
      const d = await res.json();
      if (!res.ok) {
        toast(d.error || "Failed to connect Stripe", "error");
      } else {
        toast(`Connected Stripe: ${d.account.accountName}`);
        setStripeKey("");
        loadSettings();
      }
    } finally {
      setStripeConnecting(false);
    }
  }

  async function disconnectStripeAccount() {
    await fetch("/api/integrations/stripe", { method: "DELETE" });
    toast("Stripe disconnected");
    loadSettings();
  }

  if (!data) {
    return <div className="h-56 rounded-[10px] bg-black/[0.04] dark:bg-white/[0.05] animate-pulse" />;
  }

  const { integrations, emailLogs } = data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Settings</h1>
        <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
          Agency branding, public booking page, and external integrations.
        </p>
      </div>

      <form onSubmit={saveBranding} className="mac-group p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[14px] font-semibold">Agency &amp; Booking Page</h2>
          <button type="submit" className="mac-btn-primary">
            <Save className="h-3.5 w-3.5" /> Save
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-[12px]">
          <div>
            <label className="block font-medium text-[#6e6e73] mb-1">Agency Name</label>
            <input
              value={form.agency_name || ""}
              onChange={(e) => setForm({ ...form, agency_name: e.target.value })}
              className="mac-input w-full"
            />
          </div>
          <div>
            <label className="block font-medium text-[#6e6e73] mb-1">Contact Email</label>
            <input
              value={form.contact_email || ""}
              onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
              className="mac-input w-full"
            />
          </div>
          <div>
            <label className="block font-medium text-[#6e6e73] mb-1">Accent Color</label>
            <div className="flex gap-2">
              <input
                type="color"
                value={form.accent_color || "#0071E3"}
                onChange={(e) => setForm({ ...form, accent_color: e.target.value })}
                className="h-8 w-10 rounded-[6px] border border-black/[0.1]"
              />
              <input
                value={form.accent_color || "#0071E3"}
                onChange={(e) => setForm({ ...form, accent_color: e.target.value })}
                className="mac-input flex-1 font-mono"
              />
            </div>
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block font-medium text-[#6e6e73] mb-1">Booking Page Headline</label>
            <input
              value={form.booking_page_headline || ""}
              onChange={(e) => setForm({ ...form, booking_page_headline: e.target.value })}
              className="mac-input w-full"
            />
          </div>
          <div className="sm:col-span-2 lg:col-span-3">
            <label className="block font-medium text-[#6e6e73] mb-1">Booking Page Description</label>
            <textarea
              rows={2}
              value={form.booking_page_description || ""}
              onChange={(e) => setForm({ ...form, booking_page_description: e.target.value })}
              className="mac-textarea w-full"
            />
          </div>
        </div>
      </form>

      {/* Stripe Revenue Integration */}
      <div className="mac-group p-5 space-y-3 text-[12px]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CreditCard className="h-4 w-4 text-[#007aff]" />
            <h2 className="text-[14px] font-semibold">Stripe Revenue</h2>
          </div>
          {stripeInfo?.connected ? (
            <span className="inline-flex items-center gap-1 text-emerald-500 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5" /> Connected
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[#86868b] font-medium">
              <AlertCircle className="h-3.5 w-3.5" /> Not Connected
            </span>
          )}
        </div>

        {stripeInfo?.connected ? (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div>
                <p className="text-[#86868b]">Account</p>
                <p className="font-medium text-[13px]">{stripeInfo.accountName || "Stripe"}</p>
              </div>
              <div>
                <p className="text-[#86868b]">Gross Revenue</p>
                <p className="font-semibold text-[13px] tabular-nums">
                  ${stripeInfo.grossRevenue.toLocaleString()} {stripeInfo.currency}
                </p>
              </div>
              <div>
                <p className="text-[#86868b]">Available Balance</p>
                <p className="font-semibold text-[13px] tabular-nums">
                  ${stripeInfo.availableBalance.toLocaleString()} {stripeInfo.currency}
                </p>
              </div>
              <div>
                <p className="text-[#86868b]">Pending Balance</p>
                <p className="font-semibold text-[13px] tabular-nums">
                  ${stripeInfo.pendingBalance.toLocaleString()} {stripeInfo.currency}
                </p>
              </div>
            </div>
            {stripeInfo.error && (
              <p className="text-red-400">{stripeInfo.error}</p>
            )}
            <button onClick={disconnectStripeAccount} className="mac-btn-secondary text-red-500">
              Disconnect Stripe
            </button>
          </div>
        ) : (
          <form onSubmit={connectStripe} className="space-y-2.5">
            <p className="text-[#6e6e73] dark:text-[#98989d]">
              Paste a Stripe Secret Key (<code>sk_live_...</code> or <code>sk_test_...</code>) or Restricted Key (<code>rk_...</code>) with read access to Balance and Charges to display live revenue on your Overview.
            </p>
            <div className="flex gap-2">
              <input
                type="password"
                required
                value={stripeKey}
                onChange={(e) => setStripeKey(e.target.value)}
                placeholder="sk_live_... or rk_live_..."
                className="mac-input flex-1 font-mono"
              />
              <button type="submit" disabled={stripeConnecting} className="mac-btn-primary">
                {stripeConnecting ? "Connecting..." : "Connect Stripe"}
              </button>
            </div>
          </form>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="mac-group p-5 space-y-3 text-[12px]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#007aff]" />
              <h2 className="text-[14px] font-semibold">Google Calendar</h2>
            </div>
            {integrations.googleCalendar.connected ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" /> Connected
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#86868b] font-medium">
                <AlertCircle className="h-3.5 w-3.5" /> Not Connected
              </span>
            )}
          </div>

          {!integrations.googleCalendar.configured ? (
            <p className="text-[#6e6e73]">
              Set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in{" "}
              <code>.env.local</code> to enable 2-way Google Calendar sync.
            </p>
          ) : integrations.googleCalendar.connected ? (
            <div className="flex items-center justify-between pt-1">
              <span>{integrations.googleCalendar.externalEmail}</span>
              <button onClick={disconnectGoogle} className="mac-btn-secondary text-red-600">
                Disconnect
              </button>
            </div>
          ) : (
            <a href="/api/integrations/google/connect" className="mac-btn-primary">
              Connect Google Calendar
            </a>
          )}
        </div>

        <div className="mac-group p-5 space-y-3 text-[12px]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 text-[#007aff]" />
              <h2 className="text-[14px] font-semibold">Resend Email</h2>
            </div>
            {integrations.resend.configured ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" /> Active
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#86868b] font-medium">
                <AlertCircle className="h-3.5 w-3.5" /> API Key Missing
              </span>
            )}
          </div>

          {!integrations.resend.configured && (
            <p className="text-[#6e6e73]">
              Set <code>RESEND_API_KEY</code> in <code>.env.local</code> to send live email confirmations and reminders.
            </p>
          )}

          <button onClick={triggerReminders} className="mac-btn-secondary">
            Run Reminder Check Now
          </button>
        </div>
      </div>

      <div className="mac-group p-5 space-y-3">
        <h2 className="text-[14px] font-semibold">Email Delivery Log</h2>
        <div className="overflow-x-auto text-[12px]">
          <table className="w-full text-left">
            <thead className="border-b border-black/[0.06] dark:border-white/[0.07] text-[#6e6e73]">
              <tr>
                <th className="py-2 pr-3 font-medium">Recipient</th>
                <th className="py-2 pr-3 font-medium">Template</th>
                <th className="py-2 pr-3 font-medium">Status</th>
                <th className="py-2 font-medium">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {emailLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-2 pr-3">{log.recipient_email}</td>
                  <td className="py-2 pr-3 font-mono text-[11px]">{log.template_name}</td>
                  <td className="py-2 pr-3">{log.status}</td>
                  <td className="py-2 text-[#86868b]">{new Date(log.sent_at).toLocaleString()}</td>
                </tr>
              ))}
              {emailLogs.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-[#86868b]">
                    No email events logged yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
