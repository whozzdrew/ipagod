"use client";

import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Calendar, Clock, Video, CheckCircle2, XCircle } from "lucide-react";

interface ManagedMeeting {
  id: string;
  meeting_type_id: string | null;
  title: string;
  client_name: string;
  client_email: string;
  start_time: string;
  end_time: string;
  timezone: string;
  status: string;
  location_value: string | null;
  duration_minutes: number | null;
}

export default function ManageBookingPage() {
  const { token } = useParams<{ token: string }>();
  const [meeting, setMeeting] = useState<ManagedMeeting | null>(null);
  const [agencyName, setAgencyName] = useState("Agency");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"view" | "reschedule" | "cancel">("view");
  const [newDate, setNewDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return d.toISOString().slice(0, 10);
  });
  const [slots, setSlots] = useState<Array<{ startIso: string; labelClient: string }>>([]);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [actionMsg, setActionMsg] = useState("");

  async function loadBooking() {
    const res = await fetch(`/api/public/manage/${token}`);
    if (!res.ok) {
      setError("This booking link is invalid or expired.");
      setLoading(false);
      return;
    }
    const data = await res.json();
    setMeeting(data.meeting);
    if (data.settings?.agency_name) setAgencyName(data.settings.agency_name);
    setLoading(false);
  }

  useEffect(() => {
    loadBooking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (mode !== "reschedule" || !meeting?.meeting_type_id) return;
    fetch(
      `/api/public/slots?date=${newDate}&meetingTypeId=${meeting.meeting_type_id}&timezone=${encodeURIComponent(
        meeting.timezone
      )}&excludeMeetingId=${meeting.id}`
    )
      .then((r) => r.json())
      .then((d) => setSlots(d.slots || []));
  }, [mode, newDate, meeting]);

  async function handleReschedule() {
    if (!selectedSlot) return;
    const res = await fetch(`/api/public/manage/${token}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ startIso: selectedSlot }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Unable to reschedule");
      return;
    }
    setActionMsg("Your meeting has been rescheduled.");
    setMode("view");
    loadBooking();
  }

  async function handleCancel() {
    const res = await fetch(`/api/public/manage/${token}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason: cancelReason }),
    });
    if (res.ok) {
      setActionMsg("Your meeting has been canceled.");
      setMode("view");
      loadBooking();
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8fafc] text-xs text-slate-500">
        Loading booking...
      </div>
    );
  }

  if (!meeting) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f8fafc] p-4 text-center">
        <p className="text-sm font-medium text-red-600 mb-3">{error}</p>
        <Link href="/book" className="text-xs text-blue-600 hover:underline">
          Book a new meeting →
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] py-12 px-4 text-slate-900">
      <div className="max-w-lg mx-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-5">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <span className="text-xs font-semibold text-slate-500">{agencyName}</span>
          <span
            className={`text-[11px] px-2 py-0.5 rounded font-medium ${
              meeting.status === "canceled"
                ? "bg-red-50 text-red-700"
                : "bg-emerald-50 text-emerald-700"
            }`}
          >
            {meeting.status}
          </span>
        </div>

        {actionMsg && (
          <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {actionMsg}
          </div>
        )}

        <div>
          <h1 className="text-lg font-semibold">{meeting.title}</h1>
          <div className="mt-3 space-y-1.5 text-xs text-slate-600">
            <div className="flex items-center gap-2">
              <Calendar className="h-3.5 w-3.5" />
              <span>
                {new Date(meeting.start_time).toLocaleString("en-US", {
                  timeZone: meeting.timezone,
                  dateStyle: "full",
                  timeStyle: "short",
                })}{" "}
                ({meeting.timezone})
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5" />
              <span>{meeting.duration_minutes || 30} minutes</span>
            </div>
            <div className="flex items-center gap-2">
              <Video className="h-3.5 w-3.5" />
              <span>{meeting.location_value || "Video Call"}</span>
            </div>
          </div>
        </div>

        {meeting.status !== "canceled" && mode === "view" && (
          <div className="flex gap-2 pt-2">
            <button
              onClick={() => setMode("reschedule")}
              className="flex-1 py-2 px-3 rounded-md bg-slate-900 text-white text-xs font-medium hover:opacity-90"
            >
              Reschedule Meeting
            </button>
            <button
              onClick={() => setMode("cancel")}
              className="flex-1 py-2 px-3 rounded-md border border-red-200 text-red-600 text-xs font-medium hover:bg-red-50"
            >
              Cancel Meeting
            </button>
          </div>
        )}

        {mode === "reschedule" && (
          <div className="space-y-3 pt-3 border-t border-slate-100 text-xs">
            <label className="block font-medium">Select new date</label>
            <input
              type="date"
              value={newDate}
              onChange={(e) => setNewDate(e.target.value)}
              className="w-full px-3 py-2 rounded border border-slate-200"
            />
            <div className="grid grid-cols-3 gap-2 max-h-44 overflow-y-auto">
              {slots.map((s) => (
                <button
                  key={s.startIso}
                  onClick={() => setSelectedSlot(s.startIso)}
                  className={`py-1.5 px-2 rounded border text-xs ${
                    selectedSlot === s.startIso
                      ? "bg-slate-900 text-white border-slate-900"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  {s.labelClient}
                </button>
              ))}
              {slots.length === 0 && (
                <p className="col-span-3 text-slate-400">No slots available on this date.</p>
              )}
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setMode("view")}
                className="px-3 py-1.5 rounded border border-slate-200"
              >
                Back
              </button>
              <button
                disabled={!selectedSlot}
                onClick={handleReschedule}
                className="px-4 py-1.5 rounded bg-slate-900 text-white font-medium disabled:opacity-40"
              >
                Confirm New Time
              </button>
            </div>
          </div>
        )}

        {mode === "cancel" && (
          <div className="space-y-3 pt-3 border-t border-slate-100 text-xs">
            <div className="flex items-center gap-2 text-red-600 font-medium">
              <XCircle className="h-4 w-4" /> Cancel this appointment?
            </div>
            <textarea
              rows={2}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Optional reason for canceling..."
              className="w-full p-2.5 rounded border border-slate-200"
            />
            <div className="flex gap-2">
              <button
                onClick={() => setMode("view")}
                className="px-3 py-1.5 rounded border border-slate-200"
              >
                Keep Meeting
              </button>
              <button
                onClick={handleCancel}
                className="px-4 py-1.5 rounded bg-red-600 text-white font-medium"
              >
                Confirm Cancellation
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
