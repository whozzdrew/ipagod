"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Search, Download, X, FolderKanban } from "lucide-react";
import { PAYMENT_STATUSES, PROJECT_STATUSES } from "@/lib/types";
import { useToast } from "./ToastProvider";

interface Client {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  company: string | null;
  contract_value: number;
  payment_status: string;
  project_count: number;
}

interface Project {
  id: string;
  client_id: string;
  name: string;
  status: string;
  budget: number | null;
}

export function ClientsClient() {
  const { toast } = useToast();
  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Client | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const [newClient, setNewClient] = useState({
    full_name: "",
    email: "",
    company: "",
    contract_value: "",
    payment_status: "Pending",
  });

  const [newProj, setNewProj] = useState({
    name: "",
    status: "Discovery",
    budget: "",
  });

  const loadData = useCallback(async () => {
    const res = await fetch(`/api/clients?search=${encodeURIComponent(search)}`);
    if (res.ok) {
      const data = await res.json();
      setClients(data.clients || []);
      setProjects(data.projects || []);
    }
    setLoading(false);
  }, [search]);

  useEffect(() => {
    const t = setTimeout(loadData, 150);
    return () => clearTimeout(t);
  }, [loadData]);

  async function handleCreateClient(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...newClient,
        contract_value: Number(newClient.contract_value) || 0,
      }),
    });
    if (res.ok) {
      toast("Client added");
      setShowAdd(false);
      setNewClient({
        full_name: "",
        email: "",
        company: "",
        contract_value: "",
        payment_status: "Pending",
      });
      loadData();
    }
  }

  async function updateClient(id: string, payload: Record<string, unknown>) {
    const res = await fetch(`/api/clients/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      toast("Client updated");
      loadData();
    }
  }

  async function handleAddProject(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: selected.id,
        name: newProj.name,
        status: newProj.status,
        budget: newProj.budget ? Number(newProj.budget) : null,
      }),
    });
    if (res.ok) {
      toast("Project added");
      setNewProj({ name: "", status: "Discovery", budget: "" });
      loadData();
    }
  }

  async function updateProjectStatus(projectId: string, status: string) {
    const res = await fetch("/api/projects", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: projectId, status }),
    });
    if (res.ok) {
      toast(`Project moved to ${status}`);
      loadData();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Clients</h1>
          <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
            Active accounts, contract values, and project delivery.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <a href="/api/clients?format=csv" className="mac-btn-secondary">
            <Download className="h-3.5 w-3.5 text-[#6e6e73]" /> Export
          </a>
          <button onClick={() => setShowAdd(true)} className="mac-btn-primary">
            <Plus className="h-3.5 w-3.5" /> Add Client
          </button>
        </div>
      </div>

      <div className="relative max-w-sm">
        <Search className="h-3.5 w-3.5 text-[#86868b] absolute left-3 top-2.5" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search clients..."
          className="mac-input w-full pl-8"
        />
      </div>

      {loading ? (
        <div className="h-48 rounded-[10px] bg-black/[0.04] dark:bg-white/[0.05] animate-pulse" />
      ) : clients.length === 0 ? (
        <div className="mac-group py-16 text-center">
          <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
            No active clients yet. Convert a won lead or add your first client.
          </p>
          <button
            onClick={() => setShowAdd(true)}
            className="mt-2.5 text-[12px] text-[#007aff] dark:text-[#0a84ff] hover:underline font-medium"
          >
            Add your first client
          </button>
        </div>
      ) : (
        <div className="mac-group divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {clients.map((c) => {
            const clientProjects = projects.filter((p) => p.client_id === c.id);
            return (
              <div
                key={c.id}
                onClick={() => setSelected(c)}
                className="p-4 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] cursor-pointer flex items-center justify-between gap-4 transition"
              >
                <div className="min-w-0">
                  <p className="text-[14px] font-medium truncate">
                    {c.company || c.full_name}
                  </p>
                  <p className="text-[12px] text-[#6e6e73] dark:text-[#98989d] truncate">
                    {c.full_name} · {c.email}
                  </p>
                </div>

                <div className="flex items-center gap-5 shrink-0 text-[12px]">
                  <span className="text-[#6e6e73] inline-flex items-center gap-1">
                    <FolderKanban className="h-3.5 w-3.5" />
                    {clientProjects.length} projects
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[11px]">
                    {c.payment_status}
                  </span>
                  <span className="font-semibold tabular-nums w-24 text-right">
                    ${c.contract_value.toLocaleString()}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Client Inspector */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-xs flex justify-end"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-[#1c1c1e] h-full overflow-y-auto p-6 border-l border-black/[0.08] dark:border-white/[0.09] space-y-5 text-[12px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-[18px] font-semibold">
                  {selected.company || selected.full_name}
                </h2>
                <p className="text-[#6e6e73]">
                  {selected.full_name} · {selected.email}
                </p>
              </div>
              <button onClick={() => setSelected(null)}>
                <X className="h-4 w-4 text-[#86868b]" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Contract Value ($)</label>
                <input
                  type="number"
                  defaultValue={selected.contract_value}
                  onBlur={(e) =>
                    updateClient(selected.id, { contract_value: Number(e.target.value) })
                  }
                  className="mac-input w-full"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Payment Status</label>
                <select
                  defaultValue={selected.payment_status}
                  onChange={(e) => updateClient(selected.id, { payment_status: e.target.value })}
                  className="mac-input w-full"
                >
                  {PAYMENT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
              <h3 className="font-semibold text-[13px]">Projects</h3>
              {projects
                .filter((p) => p.client_id === selected.id)
                .map((p) => (
                  <div
                    key={p.id}
                    className="mac-group p-3 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="font-medium text-[13px]">{p.name}</p>
                      {p.budget && (
                        <p className="text-[#6e6e73] tabular-nums">${p.budget.toLocaleString()}</p>
                      )}
                    </div>
                    <select
                      value={p.status}
                      onChange={(e) => updateProjectStatus(p.id, e.target.value)}
                      className="mac-input h-7 text-[12px]"
                    >
                      {PROJECT_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}

              <form onSubmit={handleAddProject} className="flex gap-2 pt-2">
                <input
                  required
                  placeholder="New project name..."
                  value={newProj.name}
                  onChange={(e) => setNewProj({ ...newProj, name: e.target.value })}
                  className="mac-input flex-1"
                />
                <input
                  type="number"
                  placeholder="Budget"
                  value={newProj.budget}
                  onChange={(e) => setNewProj({ ...newProj, budget: e.target.value })}
                  className="mac-input w-24"
                />
                <button type="submit" className="mac-btn-primary">
                  Add
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Add Client Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateClient}
            className="w-full max-w-md rounded-[14px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1e1e20] p-5 space-y-3 shadow-2xl text-[12px]"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Add Client</h2>
              <button type="button" onClick={() => setShowAdd(false)}>
                <X className="h-4 w-4 text-[#86868b]" />
              </button>
            </div>
            <input
              required
              placeholder="Contact Name *"
              value={newClient.full_name}
              onChange={(e) => setNewClient({ ...newClient, full_name: e.target.value })}
              className="mac-input w-full"
            />
            <input
              type="email"
              required
              placeholder="Email *"
              value={newClient.email}
              onChange={(e) => setNewClient({ ...newClient, email: e.target.value })}
              className="mac-input w-full"
            />
            <input
              placeholder="Company Name"
              value={newClient.company}
              onChange={(e) => setNewClient({ ...newClient, company: e.target.value })}
              className="mac-input w-full"
            />
            <input
              type="number"
              placeholder="Contract Value ($)"
              value={newClient.contract_value}
              onChange={(e) => setNewClient({ ...newClient, contract_value: e.target.value })}
              className="mac-input w-full"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="mac-btn-secondary">
                Cancel
              </button>
              <button type="submit" className="mac-btn-primary">
                Save Client
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
