"use client";

import React, { useEffect, useState } from "react";
import { Plus, Trash2, Save, CalendarOff } from "lucide-react";
import { useToast } from "./ToastProvider";
import type { BookingQuestion, MeetingType } from "@/lib/types";

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface WeeklyRow {
  day_of_week: number;
  is_enabled: number;
  start_time: string;
  end_time: string;
}

interface ExceptionRow {
  id: string;
  date: string;
  is_available: number;
  start_time: string | null;
  end_time: string | null;
  reason: string | null;
}

export function AvailabilityClient() {
  const { toast } = useToast();
  const [weekly, setWeekly] = useState<WeeklyRow[]>([]);
  const [exceptions, setExceptions] = useState<ExceptionRow[]>([]);
  const [settings, setSettings] = useState({
    timezone: "America/New_York",
    slot_interval_minutes: 30,
    min_notice_hours: 2,
    max_days_advance: 60,
    default_meeting_duration: 30,
  });
  const [meetingTypes, setMeetingTypes] = useState<MeetingType[]>([]);
  const [questions, setQuestions] = useState<BookingQuestion[]>([]);
  const [loading, setLoading] = useState(true);

  const [newExc, setNewExc] = useState({
    date: "",
    is_available: false,
    start_time: "10:00",
    end_time: "14:00",
    reason: "",
  });

  const [newMt, setNewMt] = useState({
    name: "",
    description: "",
    duration_minutes: 30,
    location_type: "google_meet",
    location_value: "",
  });

  const [newQ, setNewQ] = useState({
    label: "",
    field_type: "text",
    options: "",
  });

  async function loadAll() {
    const [aRes, mRes] = await Promise.all([
      fetch("/api/availability"),
      fetch("/api/meeting-types"),
    ]);
    if (aRes.ok) {
      const aData = await aRes.json();
      setWeekly(aData.weekly);
      setExceptions(aData.exceptions);
      if (aData.settings) setSettings(aData.settings);
    }
    if (mRes.ok) {
      const mData = await mRes.json();
      setMeetingTypes(mData.meetingTypes);
      setQuestions(mData.questions);
    }
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveAvailability() {
    const res = await fetch("/api/availability", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ weekly, settings }),
    });
    if (res.ok) toast("Availability saved");
    else toast("Failed to save", "error");
  }

  async function addException(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/availability", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newExc),
    });
    if (res.ok) {
      toast("Date override added");
      setNewExc({ date: "", is_available: false, start_time: "10:00", end_time: "14:00", reason: "" });
      loadAll();
    }
  }

  async function deleteException(id: string) {
    await fetch(`/api/availability?id=${id}`, { method: "DELETE" });
    loadAll();
  }

  async function addMeetingType(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/meeting-types", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newMt),
    });
    if (res.ok) {
      toast("Meeting type added");
      setNewMt({ name: "", description: "", duration_minutes: 30, location_type: "google_meet", location_value: "" });
      loadAll();
    }
  }

  async function toggleMeetingType(mt: MeetingType) {
    await fetch("/api/meeting-types", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: mt.id, is_active: !mt.is_active }),
    });
    loadAll();
  }

  async function addQuestion(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/meeting-types", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "question",
        label: newQ.label,
        field_type: newQ.field_type,
        options: newQ.field_type === "select" ? newQ.options.split(",").map((s) => s.trim()).filter(Boolean) : null,
      }),
    });
    if (res.ok) {
      toast("Question added");
      setNewQ({ label: "", field_type: "text", options: "" });
      loadAll();
    }
  }

  async function deleteQuestion(id: string) {
    await fetch(`/api/meeting-types?id=${id}&kind=question`, { method: "DELETE" });
    loadAll();
  }

  if (loading) {
    return <div className="h-56 rounded-[10px] bg-black/[0.04] dark:bg-white/[0.05] animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">Availability</h1>
          <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
            Working hours, blocked dates, meeting types, and booking questions.
          </p>
        </div>
        <button onClick={saveAvailability} className="mac-btn-primary">
          <Save className="h-3.5 w-3.5" /> Save Rules
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="mac-group p-5 space-y-3">
          <h2 className="text-[14px] font-semibold">Weekly Hours</h2>
          <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
            {weekly.map((row, idx) => (
              <div key={row.day_of_week} className="flex items-center justify-between gap-3 py-2 text-[13px]">
                <label className="flex items-center gap-2.5 w-28 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(row.is_enabled)}
                    onChange={(e) => {
                      const next = [...weekly];
                      next[idx] = { ...row, is_enabled: e.target.checked ? 1 : 0 };
                      setWeekly(next);
                    }}
                  />
                  <span className="font-medium">{DAY_NAMES[row.day_of_week]}</span>
                </label>

                {row.is_enabled ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="time"
                      value={row.start_time}
                      onChange={(e) => {
                        const next = [...weekly];
                        next[idx] = { ...row, start_time: e.target.value };
                        setWeekly(next);
                      }}
                      className="mac-input h-7 text-[12px]"
                    />
                    <span className="text-[#86868b]">–</span>
                    <input
                      type="time"
                      value={row.end_time}
                      onChange={(e) => {
                        const next = [...weekly];
                        next[idx] = { ...row, end_time: e.target.value };
                        setWeekly(next);
                      }}
                      className="mac-input h-7 text-[12px]"
                    />
                  </div>
                ) : (
                  <span className="text-[12px] text-[#86868b]">Unavailable</span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-5">
          <div className="mac-group p-5 space-y-3">
            <h2 className="text-[14px] font-semibold">Scheduling Rules</h2>
            <div className="grid grid-cols-2 gap-3 text-[12px]">
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Timezone</label>
                <select
                  value={settings.timezone}
                  onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}
                  className="mac-input w-full"
                >
                  {["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London", "UTC"].map((tz) => (
                    <option key={tz} value={tz}>{tz}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Slot Interval</label>
                <select
                  value={settings.slot_interval_minutes}
                  onChange={(e) => setSettings({ ...settings, slot_interval_minutes: Number(e.target.value) })}
                  className="mac-input w-full"
                >
                  <option value={15}>15 min</option>
                  <option value={30}>30 min</option>
                  <option value={45}>45 min</option>
                  <option value={60}>60 min</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Min Notice (hrs)</label>
                <input
                  type="number"
                  min={0}
                  value={settings.min_notice_hours}
                  onChange={(e) => setSettings({ ...settings, min_notice_hours: Number(e.target.value) })}
                  className="mac-input w-full"
                />
              </div>
              <div>
                <label className="block font-medium text-[#6e6e73] mb-1">Max Days Ahead</label>
                <input
                  type="number"
                  min={1}
                  value={settings.max_days_advance}
                  onChange={(e) => setSettings({ ...settings, max_days_advance: Number(e.target.value) })}
                  className="mac-input w-full"
                />
              </div>
            </div>
          </div>

          <div className="mac-group p-5 space-y-3">
            <h2 className="text-[14px] font-semibold">Date Overrides &amp; Holidays</h2>
            <form onSubmit={addException} className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <input
                type="date"
                required
                value={newExc.date}
                onChange={(e) => setNewExc({ ...newExc, date: e.target.value })}
                className="mac-input"
              />
              <select
                value={newExc.is_available ? "custom" : "blocked"}
                onChange={(e) => setNewExc({ ...newExc, is_available: e.target.value === "custom" })}
                className="mac-input"
              >
                <option value="blocked">Block Day</option>
                <option value="custom">Custom</option>
              </select>
              <input
                placeholder="Reason"
                value={newExc.reason}
                onChange={(e) => setNewExc({ ...newExc, reason: e.target.value })}
                className="mac-input"
              />
              <button type="submit" className="mac-btn-primary">Add</button>
            </form>

            <div className="space-y-1.5 max-h-36 overflow-y-auto text-[12px]">
              {exceptions.map((ex) => (
                <div key={ex.id} className="flex items-center justify-between py-1.5 px-2.5 rounded-[7px] bg-black/[0.03] dark:bg-white/[0.04]">
                  <div className="flex items-center gap-2">
                    <CalendarOff className="h-3.5 w-3.5 text-[#86868b]" />
                    <span className="font-medium">{ex.date}</span>
                    <span className="text-[#6e6e73]">{ex.is_available ? `${ex.start_time}–${ex.end_time}` : "Blocked"}</span>
                  </div>
                  <button onClick={() => deleteException(ex.id)} className="text-[#86868b] hover:text-red-500">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Meeting Types */}
      <div className="mac-group p-5 space-y-4">
        <h2 className="text-[14px] font-semibold">Meeting Types</h2>
        <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {meetingTypes.map((mt) => (
            <div key={mt.id} className="py-3 flex items-center justify-between gap-3 text-[13px]">
              <div>
                <p className="font-medium">{mt.name}</p>
                <p className="text-[12px] text-[#6e6e73]">
                  {mt.duration_minutes} min · {mt.location_type.replace("_", " ")}
                </p>
              </div>
              <input
                type="checkbox"
                checked={Boolean(mt.is_active)}
                onChange={() => toggleMeetingType(mt)}
              />
            </div>
          ))}
        </div>

        <form onSubmit={addMeetingType} className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-2">
          <input
            required
            placeholder="New meeting type..."
            value={newMt.name}
            onChange={(e) => setNewMt({ ...newMt, name: e.target.value })}
            className="mac-input sm:col-span-2"
          />
          <input
            type="number"
            min={15}
            step={15}
            value={newMt.duration_minutes}
            onChange={(e) => setNewMt({ ...newMt, duration_minutes: Number(e.target.value) })}
            className="mac-input"
          />
          <select
            value={newMt.location_type}
            onChange={(e) => setNewMt({ ...newMt, location_type: e.target.value })}
            className="mac-input"
          >
            <option value="google_meet">Google Meet</option>
            <option value="zoom">Zoom</option>
            <option value="phone">Phone</option>
            <option value="custom">Custom Link</option>
          </select>
          <button type="submit" className="mac-btn-primary">
            <Plus className="h-3.5 w-3.5" /> Add Type
          </button>
        </form>
      </div>

      {/* Custom Booking Questions */}
      <div className="mac-group p-5 space-y-3">
        <h2 className="text-[14px] font-semibold">Booking Form Questions</h2>
        <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
          {questions.map((q) => (
            <div key={q.id} className="py-2.5 flex items-center justify-between text-[13px]">
              <span>
                {q.label}{" "}
                <span className="text-[11px] text-[#86868b] ml-1">({q.field_type})</span>
              </span>
              <button onClick={() => deleteQuestion(q.id)} className="text-[#86868b] hover:text-red-500">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
          {questions.length === 0 && (
            <p className="py-4 text-[12px] text-[#86868b]">No custom questions added.</p>
          )}
        </div>

        <form onSubmit={addQuestion} className="grid grid-cols-1 sm:grid-cols-5 gap-2 pt-2">
          <input
            required
            placeholder="Question label..."
            value={newQ.label}
            onChange={(e) => setNewQ({ ...newQ, label: e.target.value })}
            className="mac-input sm:col-span-2"
          />
          <select
            value={newQ.field_type}
            onChange={(e) => setNewQ({ ...newQ, field_type: e.target.value })}
            className="mac-input"
          >
            <option value="text">Short Text</option>
            <option value="textarea">Long Text</option>
            <option value="select">Dropdown</option>
          </select>
          <input
            placeholder="Options (comma-separated)"
            disabled={newQ.field_type !== "select"}
            value={newQ.options}
            onChange={(e) => setNewQ({ ...newQ, options: e.target.value })}
            className="mac-input disabled:opacity-40"
          />
          <button type="submit" className="mac-btn-primary">
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
        </form>
      </div>
    </div>
  );
}
