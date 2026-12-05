"use client";

import React, { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { USER_ROLES, type UserRole } from "@/lib/types";
import { useToast } from "./ToastProvider";

interface Member {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  job_title: string | null;
  lead_count: number;
  meeting_count: number;
}

export function TeamClient({ currentUserRole }: { currentUserRole: UserRole }) {
  const { toast } = useToast();
  const [members, setMembers] = useState<Member[]>([]);
  const [activities, setActivities] = useState<
    Array<{ id: string; summary: string; actor_name: string | null; created_at: string }>
  >([]);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    role: "Sales" as UserRole,
    job_title: "",
    password: "",
  });

  const canManage = currentUserRole === "Owner" || currentUserRole === "Administrator";

  async function loadTeam() {
    const res = await fetch("/api/team");
    if (res.ok) {
      const data = await res.json();
      setMembers(data.members || []);
      setActivities(data.activities || []);
    }
  }

  useEffect(() => {
    loadTeam();
  }, []);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/team", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Failed to add member", "error");
      return;
    }
    toast("Team member added");
    setShowAdd(false);
    setForm({ name: "", email: "", role: "Sales", job_title: "", password: "" });
    loadTeam();
  }

  async function updateRole(id: string, role: UserRole) {
    const res = await fetch("/api/team", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, role }),
    });
    if (res.ok) {
      toast("Role updated");
      loadTeam();
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Team</h1>
          <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
            Members, roles, and workload distribution.
          </p>
        </div>
        {canManage && (
          <button onClick={() => setShowAdd(true)} className="mac-btn-primary">
            <Plus className="h-3.5 w-3.5" /> Add Member
          </button>
        )}
      </div>

      <div className="mac-group divide-y divide-black/[0.05] dark:divide-white/[0.06]">
        {members.map((m) => (
          <div key={m.id} className="p-4 flex items-center justify-between gap-4 text-[13px]">
            <div>
              <p className="font-medium">{m.name}</p>
              <p className="text-[12px] text-[#6e6e73]">
                {m.email} · {m.job_title || "Member"}
              </p>
            </div>

            <div className="flex items-center gap-4">
              <span className="text-[12px] text-[#6e6e73] tabular-nums">
                {m.lead_count} leads · {m.meeting_count} calls
              </span>
              {canManage ? (
                <select
                  value={m.role}
                  onChange={(e) => updateRole(m.id, e.target.value as UserRole)}
                  className="mac-input h-7 text-[12px]"
                >
                  {USER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="text-[12px]">{m.role}</span>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="mac-group p-5">
        <h2 className="text-[14px] font-semibold mb-3">Activity Log</h2>
        <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06] text-[13px]">
          {activities.length === 0 ? (
            <p className="py-6 text-center text-[#86868b]">No activity yet.</p>
          ) : (
            activities.map((a) => (
              <div key={a.id} className="py-2.5 flex justify-between gap-4">
                <span>{a.summary}</span>
                <span className="text-[12px] text-[#86868b] shrink-0">
                  {a.actor_name || "System"} · {new Date(a.created_at).toLocaleDateString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleAdd}
            className="w-full max-w-md rounded-[14px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1e1e20] p-5 space-y-3 shadow-2xl text-[12px]"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Add Team Member</h2>
              <button type="button" onClick={() => setShowAdd(false)}>
                <X className="h-4 w-4 text-[#86868b]" />
              </button>
            </div>
            <input
              required
              placeholder="Full Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="mac-input w-full"
            />
            <input
              type="email"
              required
              placeholder="Email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="mac-input w-full"
            />
            <input
              placeholder="Job Title"
              value={form.job_title}
              onChange={(e) => setForm({ ...form, job_title: e.target.value })}
              className="mac-input w-full"
            />
            <select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
              className="mac-input w-full"
            >
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <input
              type="password"
              required
              minLength={8}
              placeholder="Password (8+ chars)"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className="mac-input w-full"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdd(false)} className="mac-btn-secondary">
                Cancel
              </button>
              <button type="submit" className="mac-btn-primary">
                Add Member
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
