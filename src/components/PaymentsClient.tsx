"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Plus, Copy, ExternalLink, CreditCard, X, Trash2 } from "lucide-react";
import { useToast } from "./ToastProvider";

interface PaymentLinkRow {
  id: string;
  title: string;
  description: string | null;
  amount: number;
  currency: string;
  billing_type: "one_time" | "subscription";
  billing_interval: string | null;
  url: string;
  client_company: string | null;
  client_name: string | null;
  is_active: number;
  created_at: string;
}

export function PaymentsClient() {
  const { toast } = useToast();
  const [connected, setConnected] = useState(false);
  const [links, setLinks] = useState<PaymentLinkRow[]>([]);
  const [clients, setClients] = useState<Array<{ id: string; full_name: string; company: string | null }>>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [creating, setCreating] = useState(false);

  const [form, setForm] = useState({
    title: "",
    description: "",
    amount: "",
    currency: "USD",
    billingType: "subscription" as "one_time" | "subscription",
    billingInterval: "month" as "month" | "year" | "week",
    clientId: "",
  });

  async function loadAll() {
    const [pRes, cRes] = await Promise.all([
      fetch("/api/integrations/stripe/payment-links"),
      fetch("/api/clients"),
    ]);
    if (pRes.ok) {
      const pData = await pRes.json();
      setConnected(Boolean(pData.connected));
      setLinks(pData.links || []);
    }
    if (cRes.ok) {
      const cData = await cRes.json();
      setClients(cData.clients || []);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const res = await fetch("/api/integrations/stripe/payment-links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          description: form.description,
          amount: Number(form.amount),
          currency: form.currency,
          billingType: form.billingType,
          billingInterval: form.billingType === "subscription" ? form.billingInterval : null,
          clientId: form.clientId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Failed to generate payment page", "error");
        return;
      }
      toast("Stripe payment page created");
      setShowNew(false);
      setForm({
        title: "",
        description: "",
        amount: "",
        currency: "USD",
        billingType: "subscription",
        billingInterval: "month",
        clientId: "",
      });
      loadAll();
    } finally {
      setCreating(false);
    }
  }

  async function toggleActive(link: PaymentLinkRow) {
    const res = await fetch("/api/integrations/stripe/payment-links", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: link.id, is_active: !link.is_active }),
    });
    if (res.ok) {
      toast(link.is_active ? "Payment link deactivated" : "Payment link reactivated");
      loadAll();
    }
  }

  async function deleteLink(id: string) {
    if (!confirm("Delete this payment link permanently?")) return;
    const res = await fetch(`/api/integrations/stripe/payment-links?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast("Payment link deleted");
      loadAll();
    }
  }

  function copyUrl(url: string) {
    navigator.clipboard.writeText(url);
    toast("Payment page URL copied");
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">
            Payment Pages
          </h1>
          <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
            Generate hosted Stripe checkout links for one-time invoices or recurring subscriptions.
          </p>
        </div>

        {connected ? (
          <button onClick={() => setShowNew(true)} className="mac-btn-primary">
            <Plus className="h-3.5 w-3.5" /> Generate Payment Page
          </button>
        ) : (
          <Link href="/settings" className="mac-btn-primary">
            <CreditCard className="h-3.5 w-3.5" /> Connect Stripe in Settings
          </Link>
        )}
      </div>

      {!loading && !connected && (
        <div className="mac-group p-8 text-center space-y-2">
          <p className="text-[14px] font-medium">Connect your Stripe account first</p>
          <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d] max-w-md mx-auto">
            Add your Stripe Secret or Restricted Key in Settings to generate real hosted checkout pages and subscriptions.
          </p>
          <Link href="/settings" className="inline-block mt-2 text-[13px] text-[#007aff] dark:text-[#0a84ff] hover:underline">
            Go to Settings →
          </Link>
        </div>
      )}

      {loading ? (
        <div className="h-48 rounded-[10px] bg-black/[0.04] dark:bg-white/[0.05] animate-pulse" />
      ) : links.length === 0 && connected ? (
        <div className="mac-group py-16 text-center">
          <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
            No payment pages generated yet.
          </p>
          <button
            onClick={() => setShowNew(true)}
            className="mt-2.5 text-[12px] text-[#007aff] dark:text-[#0a84ff] hover:underline font-medium"
          >
            Create your first payment or subscription link
          </button>
        </div>
      ) : links.length > 0 ? (
        <div className="mac-group divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {links.map((l) => (
            <div
              key={l.id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <p className={`text-[14px] font-medium ${!l.is_active ? "line-through text-[#86868b]" : ""}`}>
                    {l.title}
                  </p>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#6e6e73] dark:text-[#98989d]">
                    {l.billing_type === "subscription"
                      ? `Recurring / ${l.billing_interval}`
                      : "One-time"}
                  </span>
                </div>
                <p className="text-[12px] text-[#6e6e73] dark:text-[#98989d] truncate">
                  <span className="font-semibold text-[#1d1d1f] dark:text-[#f5f5f7] tabular-nums">
                    ${l.amount.toLocaleString()} {l.currency}
                  </span>
                  {l.client_company || l.client_name
                    ? ` · ${l.client_company || l.client_name}`
                    : ""}
                  {l.description ? ` · ${l.description}` : ""}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => copyUrl(l.url)}
                  className="mac-btn-secondary h-7 text-[12px]"
                >
                  <Copy className="h-3 w-3" /> Copy Link
                </button>
                <a
                  href={l.url}
                  target="_blank"
                  rel="noreferrer"
                  className="mac-btn-secondary h-7 text-[12px]"
                >
                  <ExternalLink className="h-3 w-3" /> Open
                </a>
                <button
                  onClick={() => toggleActive(l)}
                  className="mac-btn-secondary h-7 text-[12px] text-[#6e6e73]"
                >
                  {l.is_active ? "Deactivate" : "Reactivate"}
                </button>
                <button
                  onClick={() => deleteLink(l.id)}
                  className="mac-btn-secondary h-7 px-2 text-[12px] text-red-500"
                  title="Delete payment link"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* Generate Payment Page Modal */}
      {showNew && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-md rounded-[14px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1e1e20] p-5 space-y-3.5 shadow-2xl text-[12px]"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Generate Stripe Payment Page</h2>
              <button type="button" onClick={() => setShowNew(false)}>
                <X className="h-4 w-4 text-[#86868b]" />
              </button>
            </div>

            {/* Segmented Billing Type */}
            <div className="grid grid-cols-2 rounded-[8px] bg-black/[0.05] dark:bg-white/[0.08] p-0.5">
              <button
                type="button"
                onClick={() => setForm({ ...form, billingType: "subscription" })}
                className={`py-1.5 rounded-[6px] font-medium transition ${
                  form.billingType === "subscription"
                    ? "bg-white dark:bg-[#2c2c2e] shadow-2xs text-[#1d1d1f] dark:text-white"
                    : "text-[#6e6e73] dark:text-[#98989d]"
                }`}
              >
                Subscription
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, billingType: "one_time" })}
                className={`py-1.5 rounded-[6px] font-medium transition ${
                  form.billingType === "one_time"
                    ? "bg-white dark:bg-[#2c2c2e] shadow-2xs text-[#1d1d1f] dark:text-white"
                    : "text-[#6e6e73] dark:text-[#98989d]"
                }`}
              >
                One-Time Payment
              </button>
            </div>

            <div>
              <label className="block font-medium text-[#6e6e73] mb-1">Product / Plan Name *</label>
              <input
                required
                placeholder={
                  form.billingType === "subscription"
                    ? "Monthly Website Retainer"
                    : "Website Design Deposit"
                }
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="mac-input w-full"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Amount *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.50"
                  required
                  placeholder="1500"
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  className="mac-input w-full"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Currency</label>
                <select
                  value={form.currency}
                  onChange={(e) => setForm({ ...form, currency: e.target.value })}
                  className="mac-input w-full"
                >
                  <option value="USD">USD — US Dollar</option>
                  <option value="MXN">MXN — Mexican Peso</option>
                  <option value="EUR">EUR — Euro</option>
                  <option value="GBP">GBP — British Pound</option>
                  <option value="CAD">CAD — Canadian Dollar</option>
                  <option value="AUD">AUD — Australian Dollar</option>
                  <option value="BRL">BRL — Brazilian Real</option>
                  <option value="COP">COP — Colombian Peso</option>
                  <option value="ARS">ARS — Argentine Peso</option>
                  <option value="CLP">CLP — Chilean Peso</option>
                  <option value="CHF">CHF — Swiss Franc</option>
                  <option value="JPY">JPY — Japanese Yen</option>
                </select>
              </div>
            </div>

            {form.billingType === "subscription" && (
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Billing Interval</label>
                <select
                  value={form.billingInterval}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      billingInterval: e.target.value as "month" | "year" | "week",
                    })
                  }
                  className="mac-input w-full"
                >
                  <option value="month">Monthly</option>
                  <option value="year">Yearly</option>
                  <option value="week">Weekly</option>
                </select>
              </div>
            )}

            {clients.length > 0 && (
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Client (Optional)</label>
                <select
                  value={form.clientId}
                  onChange={(e) => setForm({ ...form, clientId: e.target.value })}
                  className="mac-input w-full"
                >
                  <option value="">None</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.company || c.full_name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block font-medium text-[#6e6e73] mb-1">Description (Optional)</label>
              <input
                placeholder="Shown on the Stripe checkout page..."
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mac-input w-full"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNew(false)} className="mac-btn-secondary">
                Cancel
              </button>
              <button type="submit" disabled={creating} className="mac-btn-primary">
                {creating ? "Generating..." : "Create Payment Link"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
