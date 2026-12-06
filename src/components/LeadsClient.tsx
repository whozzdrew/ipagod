"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Search,
  Download,
  Upload,
  X,
  Building2,
  Mail,
  Phone,
  Globe,
  DollarSign,
  Calendar,
  ArrowRightCircle,
  Trash2,
} from "lucide-react";
import { LEAD_STAGES, PAYMENT_STATUSES, PROJECT_STATUSES, type LeadStage } from "@/lib/types";
import { useToast } from "./ToastProvider";

interface Lead {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  company: string | null;
  website: string | null;
  industry: string | null;
  source: string | null;
  estimated_budget: number | null;
  project_type: string | null;
  project_requirements: string | null;
  stage: LeadStage;
  tags_json: string;
  assignee_name: string | null;
  meeting_count: number;
  is_converted: number;
  created_at: string;
}

interface LeadDetail {
  lead: Lead;
  meetings: Array<{
    id: string;
    title: string;
    start_time: string;
    status: string;
  }>;
  notes: Array<{
    id: string;
    content: string;
    author_name: string | null;
    created_at: string;
  }>;
  activities: Array<{
    id: string;
    summary: string;
    created_at: string;
  }>;
  client: { id: string; contract_value: number } | null;
}

export function LeadsClient() {
  const { toast } = useToast();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"kanban" | "table">("kanban");
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("ALL");
  const [sort, setSort] = useState("created_desc");
  const [draggedId, setDraggedId] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [selectedLead, setSelectedLead] = useState<LeadDetail | null>(null);
  const [noteInput, setNoteInput] = useState("");
  const [showConvert, setShowConvert] = useState(false);

  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    company: "",
    website: "",
    industry: "",
    source: "Website Booking",
    estimated_budget: "",
    project_type: "",
    project_requirements: "",
    stage: "New Lead" as LeadStage,
    tags: "",
  });

  const [convertForm, setConvertForm] = useState({
    contract_value: "",
    payment_status: "Deposit Paid" as (typeof PAYMENT_STATUSES)[number],
    project_name: "",
    project_status: "Discovery" as (typeof PROJECT_STATUSES)[number],
  });

  const loadLeads = useCallback(async () => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (stageFilter !== "ALL") params.set("stage", stageFilter);
    params.set("sort", sort);
    const res = await fetch(`/api/leads?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setLeads(data.leads);
    }
    setLoading(false);
  }, [search, stageFilter, sort]);

  useEffect(() => {
    const t = setTimeout(loadLeads, 150);
    return () => clearTimeout(t);
  }, [loadLeads]);

  async function openLeadDetail(id: string) {
    const res = await fetch(`/api/leads/${id}`);
    if (res.ok) {
      const data = await res.json();
      setSelectedLead(data);
      setConvertForm((prev) => ({
        ...prev,
        contract_value: String(data.lead.estimated_budget || ""),
        project_name: `${data.lead.company || data.lead.full_name} — ${data.lead.project_type || "Project"}`,
      }));
    }
  }

  async function handleStageChange(leadId: string, newStage: LeadStage) {
    setLeads((prev) =>
      prev.map((l) => (l.id === leadId ? { ...l, stage: newStage } : l))
    );
    const res = await fetch(`/api/leads/${leadId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: newStage }),
    });
    if (res.ok) {
      toast(`Moved to ${newStage}`);
      if (selectedLead?.lead.id === leadId) openLeadDetail(leadId);
    } else {
      toast("Failed to update stage", "error");
      loadLeads();
    }
  }

  async function handleCreateLead(e: React.FormEvent, allowDuplicate = false) {
    e.preventDefault();
    const res = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
        allowDuplicate,
      }),
    });
    const data = await res.json();
    if (res.status === 409) {
      if (confirm(`${data.error}\n\nCreate anyway?`)) handleCreateLead(e, true);
      return;
    }
    if (!res.ok) {
      toast(data.error || "Failed to create lead", "error");
      return;
    }
    toast("Lead added");
    setShowAdd(false);
    setForm({
      full_name: "",
      email: "",
      phone: "",
      company: "",
      website: "",
      industry: "",
      source: "Website Booking",
      estimated_budget: "",
      project_type: "",
      project_requirements: "",
      stage: "New Lead",
      tags: "",
    });
    loadLeads();
  }

  async function handleAddNote(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLead || !noteInput.trim()) return;
    const res = await fetch(`/api/leads/${selectedLead.lead.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note: noteInput.trim(), last_contact_at: new Date().toISOString() }),
    });
    if (res.ok) {
      setNoteInput("");
      toast("Note saved");
      openLeadDetail(selectedLead.lead.id);
    }
  }

  async function handleConvertToClient(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLead) return;
    const res = await fetch(`/api/leads/${selectedLead.lead.id}/convert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...convertForm,
        contract_value: Number(convertForm.contract_value) || 0,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Conversion failed", "error");
      return;
    }
    toast("Converted to active client");
    setShowConvert(false);
    openLeadDetail(selectedLead.lead.id);
    loadLeads();
  }

  async function handleDeleteLead(id: string) {
    if (!confirm("Delete this lead permanently?")) return;
    const res = await fetch(`/api/leads/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast("Lead deleted");
      setSelectedLead(null);
      loadLeads();
    }
  }

  async function handleCsvImport(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/leads/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csv: csvText }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Import failed", "error");
      return;
    }
    toast(`Imported ${data.imported} leads`);
    setShowImport(false);
    setCsvText("");
    loadLeads();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Leads</h1>
          <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
            Track prospects through your pipeline and convert won deals to clients.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* macOS Segmented Control */}
          <div className="inline-flex rounded-[8px] bg-black/[0.05] dark:bg-white/[0.08] p-0.5 text-[12px]">
            <button
              onClick={() => setView("kanban")}
              className={`px-3 py-1 rounded-[6px] font-medium transition ${
                view === "kanban"
                  ? "bg-white dark:bg-[#2c2c2e] shadow-2xs text-[#1d1d1f] dark:text-white"
                  : "text-[#6e6e73] dark:text-[#98989d]"
              }`}
            >
              Board
            </button>
            <button
              onClick={() => setView("table")}
              className={`px-3 py-1 rounded-[6px] font-medium transition ${
                view === "table"
                  ? "bg-white dark:bg-[#2c2c2e] shadow-2xs text-[#1d1d1f] dark:text-white"
                  : "text-[#6e6e73] dark:text-[#98989d]"
              }`}
            >
              List
            </button>
          </div>

          <a href="/api/leads/export" className="mac-btn-secondary">
            <Download className="h-3.5 w-3.5 text-[#6e6e73]" /> Export
          </a>
          <button onClick={() => setShowImport(true)} className="mac-btn-secondary">
            <Upload className="h-3.5 w-3.5 text-[#6e6e73]" /> Import
          </button>
          <button onClick={() => setShowAdd(true)} className="mac-btn-primary">
            <Plus className="h-3.5 w-3.5" /> New Lead
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="h-3.5 w-3.5 text-[#86868b] absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search leads..."
            className="mac-input w-full pl-8"
          />
        </div>

        <select
          value={stageFilter}
          onChange={(e) => setStageFilter(e.target.value)}
          className="mac-input"
        >
          <option value="ALL">All Stages</option>
          {LEAD_STAGES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={sort}
          onChange={(e) => setSort(e.target.value)}
          className="mac-input"
        >
          <option value="created_desc">Newest</option>
          <option value="budget_desc">Highest Budget</option>
          <option value="name_asc">Name A–Z</option>
          <option value="follow_up">Next Follow-up</option>
        </select>
      </div>

      {loading ? (
        <div className="h-56 rounded-[10px] bg-black/[0.04] dark:bg-white/[0.05] animate-pulse" />
      ) : view === "kanban" ? (
        <div className="flex gap-3 overflow-x-auto pb-4">
          {LEAD_STAGES.map((stage) => {
            const stageLeads = leads.filter((l) => l.stage === stage);
            const stageValue = stageLeads.reduce(
              (acc, l) => acc + (l.estimated_budget || 0),
              0
            );
            return (
              <div
                key={stage}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (draggedId) {
                    handleStageChange(draggedId, stage);
                    setDraggedId(null);
                  }
                }}
                className="w-64 shrink-0 rounded-[10px] bg-[#f5f5f7]/80 dark:bg-[#1c1c1e]/80 border border-black/[0.06] dark:border-white/[0.07] flex flex-col max-h-[68vh]"
              >
                <div className="px-3.5 py-2.5 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between">
                  <span className="text-[12px] font-semibold">{stage}</span>
                  <span className="text-[11px] text-[#6e6e73] tabular-nums">
                    {stageLeads.length}
                    {stageValue > 0 ? ` · $${stageValue.toLocaleString()}` : ""}
                  </span>
                </div>

                <div className="p-2 space-y-2 overflow-y-auto flex-1">
                  {stageLeads.map((lead) => (
                    <div
                      key={lead.id}
                      draggable
                      onDragStart={() => setDraggedId(lead.id)}
                      onClick={() => openLeadDetail(lead.id)}
                      className="p-3 rounded-[8px] bg-white dark:bg-[#252528] border border-black/[0.06] dark:border-white/[0.08] cursor-pointer hover:border-[#007aff]/40 transition shadow-[0_0.5px_1px_rgba(0,0,0,0.04)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-medium leading-snug">
                          {lead.full_name}
                        </p>
                        <div className="flex items-center gap-1 shrink-0">
                          {lead.is_converted > 0 && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-medium">
                              Client
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteLead(lead.id);
                            }}
                            title="Delete lead"
                            className="p-0.5 rounded text-[#86868b] hover:text-red-500"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                      {lead.company && (
                        <p className="text-[12px] text-[#6e6e73] dark:text-[#98989d] mt-0.5">
                          {lead.company}
                        </p>
                      )}
                      <div className="flex items-center justify-between mt-2.5 text-[11px] text-[#86868b] tabular-nums">
                        <span>
                          {lead.estimated_budget
                            ? `$${lead.estimated_budget.toLocaleString()}`
                            : "—"}
                        </span>
                        <span>{lead.meeting_count} calls</span>
                      </div>
                    </div>
                  ))}
                  {stageLeads.length === 0 && (
                    <p className="text-[11px] text-[#86868b] text-center py-6">
                      Empty
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="mac-group overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-black/[0.06] dark:border-white/[0.07] text-[12px] text-[#6e6e73] dark:text-[#98989d]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Name</th>
                <th className="py-2.5 px-4 font-medium">Company</th>
                <th className="py-2.5 px-4 font-medium">Stage</th>
                <th className="py-2.5 px-4 font-medium">Budget</th>
                <th className="py-2.5 px-4 font-medium">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-[#86868b]">
                    No leads yet. Click &ldquo;New Lead&rdquo; to add one.
                  </td>
                </tr>
              ) : (
                leads.map((l) => (
                  <tr
                    key={l.id}
                    onClick={() => openLeadDetail(l.id)}
                    className="hover:bg-black/[0.02] dark:hover:bg-white/[0.03] cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-medium">
                      {l.full_name}
                      <div className="text-[11px] text-[#86868b] font-normal">
                        {l.email}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">{l.company || "—"}</td>
                    <td className="py-2.5 px-4" onClick={(e) => e.stopPropagation()}>
                      <select
                        value={l.stage}
                        onChange={(e) =>
                          handleStageChange(l.id, e.target.value as LeadStage)
                        }
                        className="mac-input h-7 text-[12px]"
                      >
                        {LEAD_STAGES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 px-4 tabular-nums">
                      {l.estimated_budget
                        ? `$${l.estimated_budget.toLocaleString()}`
                        : "—"}
                    </td>
                    <td className="py-2.5 px-4 text-[#6e6e73]">{l.source || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Inspector Drawer */}
      {selectedLead && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-xs flex justify-end"
          onClick={() => setSelectedLead(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#1c1c1e] h-full overflow-y-auto p-6 shadow-2xl border-l border-black/[0.08] dark:border-white/[0.09] space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[18px] font-semibold">{selectedLead.lead.full_name}</h2>
                <p className="text-[12px] text-[#6e6e73]">
                  {selectedLead.lead.company || "Independent"} ·{" "}
                  {selectedLead.lead.industry || "General"}
                </p>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => handleDeleteLead(selectedLead.lead.id)}
                  className="p-1.5 rounded-[6px] text-[#86868b] hover:text-red-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setSelectedLead(null)}
                  className="p-1.5 rounded-[6px] text-[#86868b] hover:text-[#1d1d1f]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedLead.lead.stage}
                onChange={(e) =>
                  handleStageChange(selectedLead.lead.id, e.target.value as LeadStage)
                }
                className="mac-input"
              >
                {LEAD_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>

              {!selectedLead.client ? (
                <button
                  onClick={() => setShowConvert(true)}
                  className="mac-btn-primary bg-emerald-600 hover:bg-emerald-700"
                >
                  <ArrowRightCircle className="h-3.5 w-3.5" /> Convert to Client
                </button>
              ) : (
                <span className="text-[12px] px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-medium">
                  Client (${selectedLead.client.contract_value.toLocaleString()})
                </span>
              )}
            </div>

            <div className="mac-group p-3.5 grid grid-cols-2 gap-3 text-[12px]">
              <div className="flex items-center gap-2">
                <Mail className="h-3.5 w-3.5 text-[#86868b]" />
                <span className="truncate">{selectedLead.lead.email}</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="h-3.5 w-3.5 text-[#86868b]" />
                <span>{selectedLead.lead.phone || "—"}</span>
              </div>
              <div className="flex items-center gap-2">
                <Building2 className="h-3.5 w-3.5 text-[#86868b]" />
                <span>{selectedLead.lead.company || "—"}</span>
              </div>
              <div className="flex items-center gap-2">
                <Globe className="h-3.5 w-3.5 text-[#86868b]" />
                <span className="truncate">{selectedLead.lead.website || "—"}</span>
              </div>
              <div className="flex items-center gap-2">
                <DollarSign className="h-3.5 w-3.5 text-[#86868b]" />
                <span className="tabular-nums">
                  {selectedLead.lead.estimated_budget
                    ? `$${selectedLead.lead.estimated_budget.toLocaleString()}`
                    : "TBD"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="h-3.5 w-3.5 text-[#86868b]" />
                <span>{selectedLead.lead.project_type || "General"}</span>
              </div>
            </div>

            <div>
              <h3 className="text-[12px] font-semibold mb-2">Notes</h3>
              <form onSubmit={handleAddNote} className="flex gap-2 mb-3">
                <input
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Add an internal note..."
                  className="mac-input flex-1"
                />
                <button type="submit" className="mac-btn-primary">
                  Save
                </button>
              </form>
              <div className="space-y-2">
                {selectedLead.notes.map((n) => (
                  <div key={n.id} className="mac-group p-3 text-[12px]">
                    <p>{n.content}</p>
                    <p className="text-[11px] text-[#86868b] mt-1">
                      {n.author_name || "Owner"} ·{" "}
                      {new Date(n.created_at).toLocaleString()}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Lead Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => handleCreateLead(e, false)}
            className="w-full max-w-lg rounded-[14px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1e1e20] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">New Lead</h2>
              <button type="button" onClick={() => setShowAdd(false)}>
                <X className="h-4 w-4 text-[#86868b]" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-[12px]">
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Full Name</label>
                <input
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  className="mac-input w-full"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="mac-input w-full"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Company</label>
                <input
                  value={form.company}
                  onChange={(e) => setForm({ ...form, company: e.target.value })}
                  className="mac-input w-full"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Phone</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="mac-input w-full"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Estimated Budget ($)</label>
                <input
                  type="number"
                  value={form.estimated_budget}
                  onChange={(e) => setForm({ ...form, estimated_budget: e.target.value })}
                  className="mac-input w-full"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Project Type</label>
                <input
                  value={form.project_type}
                  onChange={(e) => setForm({ ...form, project_type: e.target.value })}
                  className="mac-input w-full"
                />
              </div>
            </div>

            <div className="text-[12px]">
              <label className="block font-medium text-[#6e6e73] mb-1">Requirements</label>
              <textarea
                rows={2}
                value={form.project_requirements}
                onChange={(e) => setForm({ ...form, project_requirements: e.target.value })}
                className="mac-textarea w-full"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="mac-btn-secondary">
                Cancel
              </button>
              <button type="submit" className="mac-btn-primary">
                Add Lead
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Convert Modal */}
      {showConvert && selectedLead && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleConvertToClient}
            className="w-full max-w-md rounded-[14px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1e1e20] p-5 space-y-3.5 shadow-2xl text-[12px]"
          >
            <h2 className="text-[15px] font-semibold">
              Convert {selectedLead.lead.full_name} to Client
            </h2>
            <div>
              <label className="block font-medium text-[#6e6e73] mb-1">Contract Value ($)</label>
              <input
                type="number"
                required
                value={convertForm.contract_value}
                onChange={(e) => setConvertForm({ ...convertForm, contract_value: e.target.value })}
                className="mac-input w-full"
              />
            </div>
            <div>
              <label className="block font-medium text-[#6e6e73] mb-1">Payment Status</label>
              <select
                value={convertForm.payment_status}
                onChange={(e) =>
                  setConvertForm({
                    ...convertForm,
                    payment_status: e.target.value as (typeof PAYMENT_STATUSES)[number],
                  })
                }
                className="mac-input w-full"
              >
                {PAYMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#6e6e73] mb-1">Initial Project Name</label>
              <input
                required
                value={convertForm.project_name}
                onChange={(e) => setConvertForm({ ...convertForm, project_name: e.target.value })}
                className="mac-input w-full"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setShowConvert(false)} className="mac-btn-secondary">
                Cancel
              </button>
              <button type="submit" className="mac-btn-primary">
                Confirm Conversion
              </button>
            </div>
          </form>
        </div>
      )}

      {/* CSV Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCsvImport}
            className="w-full max-w-lg rounded-[14px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1e1e20] p-5 space-y-3 shadow-2xl text-[12px]"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Import CSV</h2>
              <button type="button" onClick={() => setShowImport(false)}>
                <X className="h-4 w-4 text-[#86868b]" />
              </button>
            </div>
            <textarea
              rows={6}
              required
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={"full_name,email,company,estimated_budget\nJane Doe,jane@company.com,Company Inc,25000"}
              className="mac-textarea w-full font-mono"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowImport(false)} className="mac-btn-secondary">
                Cancel
              </button>
              <button type="submit" className="mac-btn-primary">
                Import
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
