"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Video,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useToast } from "./ToastProvider";

interface Meeting {
  id: string;
  assigned_to: string | null;
  title: string;
  client_name: string;
  client_email: string;
  company: string | null;
  start_time: string;
  end_time: string;
  status: string;
  location_type: string;
  internal_notes: string | null;
  outcome: string | null;
  meeting_type_color: string | null;
  assignee_name: string | null;
}

export function MeetingsClient() {
  const { toast } = useToast();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"agenda" | "month" | "week" | "day">("agenda");
  const [tab, setTab] = useState<"upcoming" | "past" | "all">("upcoming");
  const [search, setSearch] = useState("");
  const [cursorDate, setCursorDate] = useState(() => new Date());

  const [selected, setSelected] = useState<Meeting | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [outcomeDraft, setOutcomeDraft] = useState("");
  const [rescheduleDate, setRescheduleDate] = useState("");
  const [rescheduleTime, setRescheduleTime] = useState("");

  const [showNew, setShowNew] = useState(false);
  const [team, setTeam] = useState<Array<{ id: string; name: string }>>([]);
  const [newForm, setNewForm] = useState({
    title: "Discovery Call",
    client_name: "",
    client_email: "",
    company: "",
    date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    time: "10:00",
    duration: 30,
    location_type: "google_meet",
    location_value: "",
    assigned_to: "",
    project_summary: "",
  });

  const loadMeetings = useCallback(async () => {
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    const res = await fetch(`/api/meetings?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setMeetings(data.meetings || []);
    }
    setLoading(false);
  }, [search]);

  useEffect(() => {
    const t = setTimeout(loadMeetings, 150);
    return () => clearTimeout(t);
  }, [loadMeetings]);

  useEffect(() => {
    fetch("/api/team")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.members) setTeam(d.members);
      });
  }, []);

  function openMeeting(m: Meeting) {
    setSelected(m);
    setNotesDraft(m.internal_notes || "");
    setOutcomeDraft(m.outcome || "");
    const d = new Date(m.start_time);
    setRescheduleDate(d.toISOString().slice(0, 10));
    setRescheduleTime(d.toISOString().slice(11, 16));
  }

  async function updateMeeting(id: string, payload: Record<string, unknown>) {
    const res = await fetch(`/api/meetings/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Update failed", "error");
      return;
    }
    toast("Meeting updated");
    loadMeetings();
    if (selected?.id === id) setSelected({ ...selected, ...data.meeting });
  }

  async function handleCreateMeeting(e: React.FormEvent) {
    e.preventDefault();
    const start = new Date(`${newForm.date}T${newForm.time}:00`);
    const end = new Date(start.getTime() + newForm.duration * 60000);
    const res = await fetch("/api/meetings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `${newForm.title} — ${newForm.client_name}`,
        client_name: newForm.client_name,
        client_email: newForm.client_email,
        company: newForm.company,
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        location_type: newForm.location_type,
        location_value: newForm.location_value,
        assigned_to: newForm.assigned_to || null,
        project_summary: newForm.project_summary,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast(data.error || "Failed to schedule", "error");
      return;
    }
    toast("Meeting scheduled");
    setShowNew(false);
    loadMeetings();
  }

  const nowIso = new Date().toISOString();
  const filtered = meetings.filter((m) => {
    if (tab === "upcoming") return m.start_time >= nowIso && m.status !== "canceled";
    if (tab === "past") return m.start_time < nowIso || m.status === "completed";
    return true;
  });

  const year = cursorDate.getFullYear();
  const month = cursorDate.getMonth();
  const firstDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const startOfWeek = new Date(cursorDate);
  startOfWeek.setDate(cursorDate.getDate() - cursorDate.getDay());
  const weekDays = Array.from({ length: 7 }).map((_, i) => {
    const d = new Date(startOfWeek);
    d.setDate(startOfWeek.getDate() + i);
    return d;
  });

  const dayStr = cursorDate.toISOString().slice(0, 10);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Meetings</h1>
          <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
            Schedule calls, track outcomes, and switch between calendar views.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-[8px] bg-black/[0.05] dark:bg-white/[0.08] p-0.5 text-[12px]">
            {(["agenda", "month", "week", "day"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={`px-2.5 py-1 rounded-[6px] capitalize font-medium transition ${
                  view === v
                    ? "bg-white dark:bg-[#2c2c2e] shadow-2xs text-[#1d1d1f] dark:text-white"
                    : "text-[#6e6e73] dark:text-[#98989d]"
                }`}
              >
                {v}
              </button>
            ))}
          </div>

          <button onClick={() => setShowNew(true)} className="mac-btn-primary">
            <Plus className="h-3.5 w-3.5" /> Schedule
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-[8px] bg-black/[0.05] dark:bg-white/[0.08] p-0.5 text-[12px]">
          {(["upcoming", "past", "all"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-3 py-1 rounded-[6px] capitalize font-medium transition ${
                tab === t
                  ? "bg-white dark:bg-[#2c2c2e] shadow-2xs text-[#1d1d1f] dark:text-white"
                  : "text-[#6e6e73] dark:text-[#98989d]"
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="relative w-64">
          <Search className="h-3.5 w-3.5 text-[#86868b] absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search meetings..."
            className="mac-input w-full pl-8"
          />
        </div>
      </div>

      {loading ? (
        <div className="h-56 rounded-[10px] bg-black/[0.04] dark:bg-white/[0.05] animate-pulse" />
      ) : view === "agenda" ? (
        <div className="mac-group divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {filtered.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
                No meetings in this view.
              </p>
              <button
                onClick={() => setShowNew(true)}
                className="mt-2 text-[12px] text-[#007aff] dark:text-[#0a84ff] hover:underline"
              >
                Schedule a meeting
              </button>
            </div>
          ) : (
            filtered.map((m) => (
              <div
                key={m.id}
                onClick={() => openMeeting(m)}
                className="p-4 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: m.meeting_type_color || "#007aff" }}
                    />
                    <span className="text-[13px] font-medium">{m.title}</span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#6e6e73] dark:text-[#98989d]">
                      {m.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[12px] text-[#6e6e73] dark:text-[#98989d]">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {new Date(m.start_time).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Video className="h-3.5 w-3.5" />
                      {m.location_type.replace("_", " ")}
                    </span>
                    {m.company && <span>· {m.company}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  {m.status !== "completed" && m.status !== "canceled" && (
                    <button
                      onClick={() => updateMeeting(m.id, { status: "completed" })}
                      className="mac-btn-secondary h-7 text-[12px]"
                    >
                      Complete
                    </button>
                  )}
                  {m.status !== "canceled" && (
                    <button
                      onClick={() => updateMeeting(m.id, { status: "canceled" })}
                      className="mac-btn-secondary h-7 text-[12px] text-red-600 dark:text-red-400"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      ) : view === "month" ? (
        <div className="mac-group p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[14px] font-semibold">
              {cursorDate.toLocaleString("en-US", { month: "long", year: "numeric" })}
            </h2>
            <div className="flex gap-1">
              <button
                onClick={() => setCursorDate(new Date(year, month - 1, 1))}
                className="mac-btn-secondary h-7 px-2"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => setCursorDate(new Date(year, month + 1, 1))}
                className="mac-btn-secondary h-7 px-2"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-[#86868b] mb-1">
            {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstDow }).map((_, i) => (
              <div key={`e-${i}`} className="h-24 rounded-[6px] bg-black/[0.02] dark:bg-white/[0.02]" />
            ))}
            {Array.from({ length: daysInMonth }).map((_, idx) => {
              const dNum = idx + 1;
              const dStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(dNum).padStart(2, "0")}`;
              const dayMeetings = meetings.filter((m) => m.start_time.startsWith(dStr));
              return (
                <div
                  key={dStr}
                  className="h-24 p-1.5 rounded-[6px] border border-black/[0.06] dark:border-white/[0.07] overflow-y-auto"
                >
                  <div className="text-[11px] font-medium text-[#6e6e73] mb-1">{dNum}</div>
                  <div className="space-y-1">
                    {dayMeetings.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => openMeeting(m)}
                        className="w-full text-left px-1.5 py-0.5 rounded text-[10px] truncate bg-[#007aff]/10 text-[#007aff] dark:text-[#0a84ff]"
                      >
                        {new Date(m.start_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} {m.client_name}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : view === "week" ? (
        <div className="mac-group p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-[14px] font-semibold">
              Week of {weekDays[0].toLocaleDateString()}
            </h2>
            <div className="flex gap-1">
              <button
                onClick={() => {
                  const d = new Date(cursorDate);
                  d.setDate(d.getDate() - 7);
                  setCursorDate(d);
                }}
                className="mac-btn-secondary h-7 px-2"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  const d = new Date(cursorDate);
                  d.setDate(d.getDate() + 7);
                  setCursorDate(d);
                }}
                className="mac-btn-secondary h-7 px-2"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-7 gap-2">
            {weekDays.map((wd) => {
              const wStr = wd.toISOString().slice(0, 10);
              const wMeetings = meetings.filter((m) => m.start_time.startsWith(wStr));
              return (
                <div
                  key={wStr}
                  className="min-h-40 p-2 rounded-[8px] border border-black/[0.06] dark:border-white/[0.07] space-y-1.5"
                >
                  <p className="text-[12px] font-semibold">
                    {wd.toLocaleDateString("en-US", { weekday: "short", day: "numeric" })}
                  </p>
                  {wMeetings.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => openMeeting(m)}
                      className="w-full text-left p-1.5 rounded bg-[#007aff]/10 text-[11px]"
                    >
                      <p className="font-medium truncate">{m.client_name}</p>
                      <p className="text-[10px] text-[#6e6e73]">
                        {new Date(m.start_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="mac-group p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[14px] font-semibold">{dayStr}</h2>
            <div className="flex gap-1">
              <button
                onClick={() => {
                  const d = new Date(cursorDate);
                  d.setDate(d.getDate() - 1);
                  setCursorDate(d);
                }}
                className="mac-btn-secondary h-7 px-2"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  const d = new Date(cursorDate);
                  d.setDate(d.getDate() + 1);
                  setCursorDate(d);
                }}
                className="mac-btn-secondary h-7 px-2"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
          {meetings.filter((m) => m.start_time.startsWith(dayStr)).length === 0 ? (
            <p className="text-[13px] text-[#86868b] py-8 text-center">
              No meetings scheduled on {dayStr}.
            </p>
          ) : (
            meetings
              .filter((m) => m.start_time.startsWith(dayStr))
              .map((m) => (
                <div
                  key={m.id}
                  onClick={() => openMeeting(m)}
                  className="p-3 rounded-[8px] border border-black/[0.06] dark:border-white/[0.07] cursor-pointer flex justify-between text-[13px]"
                >
                  <span className="font-medium">{m.title}</span>
                  <span className="text-[#6e6e73]">
                    {new Date(m.start_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
              ))
          )}
        </div>
      )}

      {/* Meeting Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full max-w-lg rounded-[14px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1e1e20] p-5 space-y-4 shadow-2xl text-[12px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-[16px] font-semibold">{selected.title}</h2>
                <p className="text-[#6e6e73]">
                  {selected.client_name} ({selected.client_email})
                </p>
              </div>
              <button onClick={() => setSelected(null)}>
                <X className="h-4 w-4 text-[#86868b]" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => updateMeeting(selected.id, { status: "completed" })}
                className="mac-btn-primary bg-emerald-600 hover:bg-emerald-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Complete
              </button>
              <button
                onClick={() => updateMeeting(selected.id, { status: "canceled" })}
                className="mac-btn-secondary text-red-600"
              >
                <XCircle className="h-3.5 w-3.5" /> Cancel
              </button>
              <select
                value={selected.assigned_to || ""}
                onChange={(e) => updateMeeting(selected.id, { assigned_to: e.target.value || null })}
                className="mac-input"
              >
                <option value="">Assign host...</option>
                {team.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
              <input
                type="date"
                value={rescheduleDate}
                onChange={(e) => setRescheduleDate(e.target.value)}
                className="mac-input"
              />
              <input
                type="time"
                value={rescheduleTime}
                onChange={(e) => setRescheduleTime(e.target.value)}
                className="mac-input"
              />
              <button
                onClick={() => {
                  const start = new Date(`${rescheduleDate}T${rescheduleTime}:00`);
                  const dur =
                    new Date(selected.end_time).getTime() - new Date(selected.start_time).getTime();
                  const end = new Date(start.getTime() + (dur || 1800000));
                  updateMeeting(selected.id, {
                    start_time: start.toISOString(),
                    end_time: end.toISOString(),
                    status: "rescheduled",
                  });
                }}
                className="mac-btn-primary"
              >
                Reschedule
              </button>
            </div>

            <div>
              <label className="block font-medium text-[#6e6e73] mb-1">Outcome</label>
              <input
                value={outcomeDraft}
                onChange={(e) => setOutcomeDraft(e.target.value)}
                placeholder="e.g., Qualified — sending proposal"
                className="mac-input w-full"
              />
            </div>

            <div>
              <label className="block font-medium text-[#6e6e73] mb-1">Internal Notes</label>
              <textarea
                rows={3}
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                className="mac-textarea w-full"
              />
            </div>

            <div className="flex justify-end">
              <button
                onClick={() =>
                  updateMeeting(selected.id, {
                    internal_notes: notesDraft,
                    outcome: outcomeDraft,
                  })
                }
                className="mac-btn-primary"
              >
                Save Notes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Schedule Modal */}
      {showNew && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateMeeting}
            className="w-full max-w-md rounded-[14px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1e1e20] p-5 space-y-3 shadow-2xl text-[12px]"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">Schedule Meeting</h2>
              <button type="button" onClick={() => setShowNew(false)}>
                <X className="h-4 w-4 text-[#86868b]" />
              </button>
            </div>
            <input
              required
              placeholder="Meeting Title"
              value={newForm.title}
              onChange={(e) => setNewForm({ ...newForm, title: e.target.value })}
              className="mac-input w-full"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Client Name"
                value={newForm.client_name}
                onChange={(e) => setNewForm({ ...newForm, client_name: e.target.value })}
                className="mac-input w-full"
              />
              <input
                type="email"
                required
                placeholder="Client Email"
                value={newForm.client_email}
                onChange={(e) => setNewForm({ ...newForm, client_email: e.target.value })}
                className="mac-input w-full"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="date"
                required
                value={newForm.date}
                onChange={(e) => setNewForm({ ...newForm, date: e.target.value })}
                className="mac-input w-full"
              />
              <input
                type="time"
                required
                value={newForm.time}
                onChange={(e) => setNewForm({ ...newForm, time: e.target.value })}
                className="mac-input w-full"
              />
              <input
                type="number"
                min={15}
                step={15}
                value={newForm.duration}
                onChange={(e) => setNewForm({ ...newForm, duration: Number(e.target.value) })}
                className="mac-input w-full"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowNew(false)} className="mac-btn-secondary">
                Cancel
              </button>
              <button type="submit" className="mac-btn-primary">
                Schedule
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
