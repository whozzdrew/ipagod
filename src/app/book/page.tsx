"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  Clock,
  Video,
  Phone,
  Globe,
  CheckCircle2,
  ArrowLeft,
  Download,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

interface PublicSettings {
  agency_name: string;
  primary_color: string;
  accent_color: string;
  contact_email: string;
  timezone: string;
  booking_page_headline: string;
  booking_page_description: string;
}

interface MeetingTypeItem {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  duration_minutes: number;
  location_type: string;
  color: string;
}

interface QuestionItem {
  id: string;
  meeting_type_id: string | null;
  label: string;
  field_key: string;
  field_type: string;
  options_json: string | null;
  is_required: number;
}

interface SlotItem {
  startIso: string;
  endIso: string;
  labelClient: string;
  labelAgency: string;
}

export default function PublicBookingPage() {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [meetingTypes, setMeetingTypes] = useState<MeetingTypeItem[]>([]);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [loadingConfig, setLoadingConfig] = useState(true);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [selectedType, setSelectedType] = useState<MeetingTypeItem | null>(null);
  const [clientTimezone, setClientTimezone] = useState("America/New_York");

  // Calendar month state
  const today = useMemo(() => new Date(), []);
  const [calMonth, setCalMonth] = useState(
    () => new Date(today.getFullYear(), today.getMonth(), 1)
  );
  const [selectedDate, setSelectedDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [slotsReason, setSlotsReason] = useState<string | undefined>();
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<SlotItem | null>(null);

  // Client form
  const [clientForm, setClientForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    company: "",
    website: "",
    industry: "",
    projectType: "",
    estimatedBudget: "",
    preferredCommunication: "Google Meet",
    additionalInfo: "",
  });
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<{
    id: string;
    title: string;
    startTime: string;
    endTime: string;
    timezone: string;
    locationValue: string;
    manageToken: string;
    manageUrl: string;
  } | null>(null);

  useEffect(() => {
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected) setClientTimezone(detected);
    } catch {
      // keep default
    }

    fetch("/api/public/booking-config")
      .then((r) => r.json())
      .then((d) => {
        setSettings(d.settings);
        setMeetingTypes(d.meetingTypes || []);
        setQuestions(d.questions || []);
        setLoadingConfig(false);
      })
      .catch(() => setLoadingConfig(false));
  }, []);

  useEffect(() => {
    if (!selectedType || !selectedDate) return;
    setLoadingSlots(true);
    setSelectedSlot(null);
    fetch(
      `/api/public/slots?date=${selectedDate}&meetingTypeId=${selectedType.id}&timezone=${encodeURIComponent(
        clientTimezone
      )}`
    )
      .then((r) => r.json())
      .then((d) => {
        setSlots(d.slots || []);
        setSlotsReason(d.reason);
        setLoadingSlots(false);
      })
      .catch(() => setLoadingSlots(false));
  }, [selectedType, selectedDate, clientTimezone]);

  const activeQuestions = useMemo(() => {
    if (!selectedType) return [];
    return questions.filter(
      (q) => q.meeting_type_id === null || q.meeting_type_id === selectedType.id
    );
  }, [questions, selectedType]);

  async function handleConfirmBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedType || !selectedSlot) return;
    setError("");
    setSubmitting(true);

    const answers = activeQuestions.map((q) => ({
      questionId: q.id,
      questionLabel: q.label,
      answerText: customAnswers[q.id] || "",
    }));

    try {
      const res = await fetch("/api/public/book", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          meetingTypeId: selectedType.id,
          startIso: selectedSlot.startIso,
          timezone: clientTimezone,
          ...clientForm,
          answers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to complete booking");
        setSubmitting(false);
        return;
      }
      setConfirmation(data.meeting);
      setStep(4);
    } catch {
      setError("Network error while confirming booking");
    } finally {
      setSubmitting(false);
    }
  }

  function downloadIcs() {
    if (!confirmation) return;
    const fmt = (iso: string) =>
      new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "BEGIN:VEVENT",
      `UID:${confirmation.id}@atelierstudio.dev`,
      `DTSTART:${fmt(confirmation.startTime)}`,
      `DTEND:${fmt(confirmation.endTime)}`,
      `SUMMARY:${confirmation.title}`,
      `LOCATION:${confirmation.locationValue}`,
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");
    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "meeting-invite.ics";
    a.click();
    URL.revokeObjectURL(url);
  }

  // Calendar grid helper
  const year = calMonth.getFullYear();
  const month = calMonth.getMonth();
  const firstDayDow = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = today.toISOString().slice(0, 10);

  if (loadingConfig) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8fafc] text-sm text-slate-500">
        Loading booking calendar...
      </div>
    );
  }

  const accent = settings?.accent_color || "#2563EB";

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900 py-10 px-4">
      <div className="max-w-4xl mx-auto">
        {/* Agency Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white border border-black/[0.08] text-xs font-medium mb-3">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: accent }}
            />
            {settings?.agency_name || "Schedule a Call"}
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
            {settings?.booking_page_headline || "Book a Strategy & Discovery Call"}
          </h1>
          <p className="text-sm text-slate-500 mt-1.5 max-w-xl mx-auto">
            {settings?.booking_page_description}
          </p>
        </div>

        {/* Stepper */}
        {step < 4 && (
          <div className="flex items-center justify-center gap-2 mb-6 text-xs text-slate-500">
            {[
              { n: 1, label: "Meeting Type" },
              { n: 2, label: "Date & Time" },
              { n: 3, label: "Your Details" },
            ].map((s, i) => (
              <React.Fragment key={s.n}>
                <span
                  className={`px-2.5 py-1 rounded-full font-medium ${
                    step === s.n
                      ? "bg-slate-900 text-white"
                      : step > s.n
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-white border border-slate-200"
                  }`}
                >
                  {s.n}. {s.label}
                </span>
                {i < 2 && <span className="text-slate-300">/</span>}
              </React.Fragment>
            ))}
          </div>
        )}

        {/* Step 1: Select Meeting Type */}
        {step === 1 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {meetingTypes.map((mt) => (
              <button
                key={mt.id}
                onClick={() => {
                  setSelectedType(mt);
                  setStep(2);
                }}
                className="text-left p-5 rounded-xl border border-slate-200 bg-white hover:border-slate-400 transition shadow-2xs flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: mt.color }}
                    />
                    <h2 className="text-sm font-semibold">{mt.name}</h2>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {mt.description}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-slate-600 pt-3 border-t border-slate-100">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5" /> {mt.duration_minutes} min
                  </span>
                  <span className="inline-flex items-center gap-1">
                    {mt.location_type === "phone" ? (
                      <Phone className="h-3.5 w-3.5" />
                    ) : (
                      <Video className="h-3.5 w-3.5" />
                    )}
                    {mt.location_type.replace("_", " ")}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Step 2: Date & Time */}
        {step === 2 && selectedType && (
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between pb-4 mb-5 border-b border-slate-100">
              <button
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
              <div className="text-xs font-medium">
                {selectedType.name} ({selectedType.duration_minutes} min)
              </div>
              <div className="flex items-center gap-1.5 text-xs">
                <Globe className="h-3.5 w-3.5 text-slate-400" />
                <select
                  value={clientTimezone}
                  onChange={(e) => setClientTimezone(e.target.value)}
                  className="border border-slate-200 rounded px-2 py-1 text-xs bg-white"
                >
                  {[
                    clientTimezone,
                    "America/New_York",
                    "America/Chicago",
                    "America/Denver",
                    "America/Los_Angeles",
                    "Europe/London",
                    "Europe/Berlin",
                    "UTC",
                  ]
                    .filter((v, i, a) => a.indexOf(v) === i)
                    .map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Month Calendar */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-semibold">
                    {calMonth.toLocaleString("en-US", {
                      month: "long",
                      year: "numeric",
                    })}
                  </span>
                  <div className="flex gap-1">
                    <button
                      onClick={() =>
                        setCalMonth(new Date(year, month - 1, 1))
                      }
                      className="p-1 rounded border border-slate-200 hover:bg-slate-50"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() =>
                        setCalMonth(new Date(year, month + 1, 1))
                      }
                      className="p-1 rounded border border-slate-200 hover:bg-slate-50"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-400 mb-1">
                  {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                    <div key={d} className="py-1">
                      {d}
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {Array.from({ length: firstDayDow }).map((_, i) => (
                    <div key={`empty-${i}`} />
                  ))}
                  {Array.from({ length: daysInMonth }).map((_, idx) => {
                    const dayNum = idx + 1;
                    const dateStr = `${year}-${String(month + 1).padStart(
                      2,
                      "0"
                    )}-${String(dayNum).padStart(2, "0")}`;
                    const isPast = dateStr < todayStr;
                    const isSelected = dateStr === selectedDate;
                    return (
                      <button
                        key={dateStr}
                        disabled={isPast}
                        onClick={() => setSelectedDate(dateStr)}
                        className={`py-2 rounded-md text-xs font-medium transition ${
                          isSelected
                            ? "bg-slate-900 text-white"
                            : isPast
                            ? "text-slate-300 cursor-not-allowed"
                            : "hover:bg-slate-100 text-slate-700"
                        }`}
                      >
                        {dayNum}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time Slots */}
              <div>
                <h3 className="text-sm font-semibold mb-3">
                  Available times for {selectedDate}
                </h3>
                {loadingSlots ? (
                  <p className="text-xs text-slate-500 py-8">Checking availability...</p>
                ) : slots.length === 0 ? (
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500">
                    {slotsReason || "No available time slots on this date."}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-72 overflow-y-auto pr-1">
                    {slots.map((slot) => (
                      <button
                        key={slot.startIso}
                        onClick={() => {
                          setSelectedSlot(slot);
                          setStep(3);
                        }}
                        className="py-2 px-3 rounded-md border border-slate-200 hover:border-slate-900 hover:bg-slate-50 text-xs font-medium transition"
                      >
                        {slot.labelClient}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Client Details Form */}
        {step === 3 && selectedType && selectedSlot && (
          <form
            onSubmit={handleConfirmBooking}
            className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs space-y-5"
          >
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Change Time
              </button>
              <div className="text-xs font-medium text-slate-700">
                {selectedType.name} · {selectedDate} at {selectedSlot.labelClient} (
                {clientTimezone})
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block font-medium mb-1">Full Name *</label>
                <input
                  required
                  value={clientForm.fullName}
                  onChange={(e) =>
                    setClientForm({ ...clientForm, fullName: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-md border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  value={clientForm.email}
                  onChange={(e) =>
                    setClientForm({ ...clientForm, email: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-md border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Phone Number *</label>
                <input
                  required
                  value={clientForm.phone}
                  onChange={(e) =>
                    setClientForm({ ...clientForm, phone: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-md border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Company / Business Name *</label>
                <input
                  required
                  value={clientForm.company}
                  onChange={(e) =>
                    setClientForm({ ...clientForm, company: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-md border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Website URL (Optional)</label>
                <input
                  value={clientForm.website}
                  onChange={(e) =>
                    setClientForm({ ...clientForm, website: e.target.value })
                  }
                  placeholder="https://"
                  className="w-full px-3 py-2 rounded-md border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Industry</label>
                <input
                  value={clientForm.industry}
                  onChange={(e) =>
                    setClientForm({ ...clientForm, industry: e.target.value })
                  }
                  placeholder="SaaS, E-commerce, Healthcare..."
                  className="w-full px-3 py-2 rounded-md border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Type of Project</label>
                <input
                  value={clientForm.projectType}
                  onChange={(e) =>
                    setClientForm({ ...clientForm, projectType: e.target.value })
                  }
                  placeholder="New Website, Web App, Redesign..."
                  className="w-full px-3 py-2 rounded-md border border-slate-200"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">Estimated Budget ($)</label>
                <input
                  value={clientForm.estimatedBudget}
                  onChange={(e) =>
                    setClientForm({ ...clientForm, estimatedBudget: e.target.value })
                  }
                  placeholder="15000"
                  className="w-full px-3 py-2 rounded-md border border-slate-200"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium mb-1">
                  Preferred Communication Method
                </label>
                <select
                  value={clientForm.preferredCommunication}
                  onChange={(e) =>
                    setClientForm({
                      ...clientForm,
                      preferredCommunication: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                >
                  <option value="Google Meet">Google Meet</option>
                  <option value="Zoom">Zoom</option>
                  <option value="Phone">Phone</option>
                  <option value="Email">Email</option>
                </select>
              </div>
            </div>

            {/* Dynamic Custom Questions */}
            {activeQuestions.length > 0 && (
              <div className="space-y-3 pt-3 border-t border-slate-100 text-xs">
                <h3 className="font-semibold text-slate-700">Project Discovery Questions</h3>
                {activeQuestions.map((q) => {
                  const opts: string[] = q.options_json
                    ? JSON.parse(q.options_json)
                    : [];
                  return (
                    <div key={q.id}>
                      <label className="block font-medium mb-1">
                        {q.label} {q.is_required ? "*" : ""}
                      </label>
                      {q.field_type === "select" ? (
                        <select
                          required={Boolean(q.is_required)}
                          value={customAnswers[q.id] || ""}
                          onChange={(e) =>
                            setCustomAnswers({ ...customAnswers, [q.id]: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-md border border-slate-200 bg-white"
                        >
                          <option value="">Select an option...</option>
                          {opts.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      ) : q.field_type === "textarea" ? (
                        <textarea
                          rows={2}
                          required={Boolean(q.is_required)}
                          value={customAnswers[q.id] || ""}
                          onChange={(e) =>
                            setCustomAnswers({ ...customAnswers, [q.id]: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-md border border-slate-200"
                        />
                      ) : (
                        <input
                          required={Boolean(q.is_required)}
                          value={customAnswers[q.id] || ""}
                          onChange={(e) =>
                            setCustomAnswers({ ...customAnswers, [q.id]: e.target.value })
                          }
                          className="w-full px-3 py-2 rounded-md border border-slate-200"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="text-xs">
              <label className="block font-medium mb-1">Additional Information</label>
              <textarea
                rows={2}
                value={clientForm.additionalInfo}
                onChange={(e) =>
                  setClientForm({ ...clientForm, additionalInfo: e.target.value })
                }
                placeholder="Share links, goals, or anything helpful before our call..."
                className="w-full px-3 py-2 rounded-md border border-slate-200"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-md bg-slate-900 text-white text-sm font-medium hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? "Confirming Booking..." : "Confirm Booking"}
            </button>
          </form>
        )}

        {/* Step 4: Confirmation */}
        {step === 4 && confirmation && (
          <div className="rounded-xl border border-slate-200 bg-white p-8 shadow-xs text-center space-y-5">
            <div className="mx-auto h-12 w-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-xl font-semibold">You&apos;re scheduled!</h2>
              <p className="text-xs text-slate-500 mt-1">
                A calendar invitation has been prepared for{" "}
                <strong>{clientForm.email}</strong>.
              </p>
            </div>

            <div className="max-w-md mx-auto text-left rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
              <p className="font-semibold text-sm">{confirmation.title}</p>
              <div className="flex items-center gap-2 text-slate-600">
                <Calendar className="h-3.5 w-3.5" />
                <span>
                  {new Date(confirmation.startTime).toLocaleString("en-US", {
                    timeZone: confirmation.timezone,
                    dateStyle: "full",
                    timeStyle: "short",
                  })}{" "}
                  ({confirmation.timezone})
                </span>
              </div>
              <div className="flex items-center gap-2 text-slate-600">
                <Video className="h-3.5 w-3.5" />
                <span>{confirmation.locationValue}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                onClick={downloadIcs}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-slate-900 text-white text-xs font-medium hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" /> Download .ics Calendar Invite
              </button>
              <Link
                href={`/book/manage/${confirmation.manageToken}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md border border-slate-200 text-xs font-medium hover:bg-slate-50"
              >
                Reschedule or Cancel <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
