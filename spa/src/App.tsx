import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutGrid,
  Users,
  Calendar,
  Briefcase,
  CreditCard,
  CheckSquare,
  FileText,
  Settings,
  Plus,
  Trash2,
  Copy,
  ExternalLink,
  CheckCircle2,
  Circle,
  LogOut,
  X,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Bell,
  BellOff,
  Pin,
  ArrowLeft,
} from "lucide-react";
import {
  supabase,
  sha256,
  LEAD_STAGES,
  CURRENCIES,
  PAYMENT_STATUSES,
  connectStripeKey,
  disconnectStripeKey,
  fetchStripeRevenue,
  createStripePaymentLinkDirect,
  toggleOrDeletePaymentLink,
} from "./supabase";

type TabId =
  | "overview"
  | "leads"
  | "meetings"
  | "notes"
  | "clients"
  | "payments"
  | "tasks"
  | "settings";
type Locale = "es" | "en";

const DICT = {
  es: {
    overview: "Resumen",
    leads: "Prospectos",
    meetings: "Calendario",
    notes: "Notas",
    clients: "Clientes",
    payments: "Pagos",
    tasks: "Tareas",
    settings: "Ajustes",
    newLead: "Nuevo Prospecto",
    newMeeting: "Agendar",
    newClient: "Nuevo Cliente",
    newPayment: "Crear Link",
    newNote: "Nueva Nota",
    signIn: "Iniciar Sesión",
    createAcc: "Crear Cuenta",
    signOut: "Salir",
    emptyLeads: "No hay prospectos aún.",
    emptyMeetings: "No hay reuniones en este día.",
    emptyClients: "No hay clientes activos aún.",
    emptyPayments: "No hay links de pago creados.",
    emptyTasks: "No hay tareas pendientes.",
    emptyNotes: "Crea tu primera nota.",
    today: "Hoy",
    remindersOn: "Recordatorios ON",
    remindersOff: "Recordatorios OFF",
  },
  en: {
    overview: "Overview",
    leads: "Leads",
    meetings: "Calendar",
    notes: "Notes",
    clients: "Clients",
    payments: "Payments",
    tasks: "Tasks",
    settings: "Settings",
    newLead: "New Lead",
    newMeeting: "Schedule",
    newClient: "Add Client",
    newPayment: "Create Link",
    newNote: "New Note",
    signIn: "Sign In",
    createAcc: "Create Account",
    signOut: "Sign Out",
    emptyLeads: "No leads yet.",
    emptyMeetings: "No meetings on this day.",
    emptyClients: "No active clients yet.",
    emptyPayments: "No payment links created.",
    emptyTasks: "No tasks yet.",
    emptyNotes: "Create your first note.",
    today: "Today",
    remindersOn: "Reminders ON",
    remindersOff: "Reminders OFF",
  },
} as const;

interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface NoteRow {
  id: string;
  title: string;
  content: string;
  is_pinned: boolean;
  updated_at: string;
}

declare global {
  interface Window {
    webkit?: {
      messageHandlers?: {
        notifications?: {
          postMessage: (msg: unknown) => void;
        };
      };
    };
  }
}

function syncNativeReminders(
  enabled: boolean,
  minutesBefore: number,
  meetings: Array<{ id: string; title: string; start_time: string; status: string }>
) {
  const upcoming = meetings
    .filter((m) => m.status === "scheduled" || m.status === "rescheduled")
    .map((m) => ({ id: m.id, title: m.title, start_time: m.start_time }));

  try {
    window.webkit?.messageHandlers?.notifications?.postMessage({
      enabled,
      minutesBefore,
      meetings: upcoming,
    });
  } catch {
    // ignore outside WKWebView
  }
}

export function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authName, setAuthName] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPass, setAuthPass] = useState("");
  const [authErr, setAuthErr] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const [tab, setTab] = useState<TabId>("overview");
  const [locale, setLocale] = useState<Locale>(() =>
    (localStorage.getItem("atelier_lang") as Locale) === "en" ? "en" : "es"
  );
  const [toastMsg, setToastMsg] = useState("");

  // Reminder preferences (persisted per device)
  const [remindersEnabled, setRemindersEnabled] = useState<boolean>(
    () => localStorage.getItem("atelier_reminders_on") !== "false"
  );
  const [reminderMinutes, setReminderMinutes] = useState<number>(
    () => Number(localStorage.getItem("atelier_reminders_min") || "15")
  );

  // Live Supabase data
  const [agencyName, setAgencyName] = useState("My Agency");
  const [leads, setLeads] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [paymentLinks, setPaymentLinks] = useState<any[]>([]);
  const [stripeRev, setStripeRev] = useState<any>({
    connected: false,
    currency: "USD",
    usdToMxnRate: 20,
    converted: {
      USD: { grossRevenue: 0, availableBalance: 0, pendingBalance: 0 },
      MXN: { grossRevenue: 0, availableBalance: 0, pendingBalance: 0 },
    },
    recentCharges: [],
  });
  const [revCurrency, setRevCurrency] = useState<"MXN" | "USD">(() =>
    localStorage.getItem("atelier_rev_curr") === "USD" ? "USD" : "MXN"
  );

  // Calendar state
  const todayStr = new Date().toISOString().slice(0, 10);
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [selectedDay, setSelectedDay] = useState(todayStr);

  // Apple Notes state
  const [noteSearch, setNoteSearch] = useState("");
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [noteTitleDraft, setNoteTitleDraft] = useState("");
  const [noteBodyDraft, setNoteBodyDraft] = useState("");
  const [noteSaveState, setNoteSaveState] = useState<"" | "saving" | "saved">("");
  const [mobileEditingNote, setMobileEditingNote] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Modals
  const [leadView, setLeadView] = useState<"board" | "list">("board");
  const [showAddLead, setShowAddLead] = useState(false);
  const [leadForm, setLeadForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    company: "",
    estimated_budget: "",
    stage: "New Lead",
  });

  const [showAddMeeting, setShowAddMeeting] = useState(false);
  const [meetingForm, setMeetingForm] = useState({
    title: "Discovery Call",
    client_name: "",
    client_email: "",
    date: todayStr,
    time: "10:00",
  });

  const [showAddClient, setShowAddClient] = useState(false);
  const [clientForm, setClientForm] = useState({
    full_name: "",
    email: "",
    company: "",
    contract_value: "",
    payment_status: "Pending",
  });

  const [showAddPay, setShowAddPay] = useState(false);
  const [payForm, setPayForm] = useState({
    title: "",
    description: "",
    amount: "",
    currency: "MXN",
    billingType: "subscription" as "subscription" | "one_time",
    billingInterval: "month" as "month" | "year" | "week",
  });
  const [payLoading, setPayLoading] = useState(false);

  const [taskTitle, setTaskTitle] = useState("");
  const [stripeKeyInput, setStripeKeyInput] = useState("");
  const [agencyNameDraft, setAgencyNameDraft] = useState("");

  const t = DICT[locale];

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(""), 3000);
  }, []);

  // Load persisted one-time session
  useEffect(() => {
    const saved = localStorage.getItem("atelier_user_v2");
    if (saved) {
      try {
        setUser(JSON.parse(saved));
      } catch {
        localStorage.removeItem("atelier_user_v2");
      }
    }
    supabase
      .from("users")
      .select("id")
      .limit(1)
      .then(({ data }) => {
        if (!data || data.length === 0) setAuthMode("register");
        setAuthReady(true);
      });
  }, []);

  const loadAll = useCallback(async () => {
    const [sRes, lRes, mRes, cRes, tRes, nRes, plRes, stRev] = await Promise.all([
      supabase.from("agency_settings").select("*").limit(1).maybeSingle(),
      supabase.from("leads").select("*").order("created_at", { ascending: false }),
      supabase.from("meetings").select("*").order("start_time", { ascending: true }),
      supabase.from("clients").select("*").order("created_at", { ascending: false }),
      supabase.from("tasks").select("*").order("created_at", { ascending: false }),
      supabase
        .from("agency_notes")
        .select("*")
        .order("is_pinned", { ascending: false })
        .order("updated_at", { ascending: false }),
      supabase.from("payment_links").select("*").order("created_at", { ascending: false }),
      fetchStripeRevenue(),
    ]);
    if (sRes.data?.agency_name) {
      setAgencyName(sRes.data.agency_name);
      setAgencyNameDraft(sRes.data.agency_name);
    }
    const mtgs = mRes.data || [];
    setLeads(lRes.data || []);
    setMeetings(mtgs);
    setClients(cRes.data || []);
    setTasks(tRes.data || []);
    setNotes((nRes.data as NoteRow[]) || []);
    setPaymentLinks(plRes.data || []);
    setStripeRev(stRev);

    syncNativeReminders(remindersEnabled, reminderMinutes, mtgs);
  }, [remindersEnabled, reminderMinutes]);

  useEffect(() => {
    if (user) loadAll();
  }, [user, loadAll]);

  function toggleReminders(nextEnabled: boolean, nextMin = reminderMinutes) {
    setRemindersEnabled(nextEnabled);
    setReminderMinutes(nextMin);
    localStorage.setItem("atelier_reminders_on", String(nextEnabled));
    localStorage.setItem("atelier_reminders_min", String(nextMin));
    syncNativeReminders(nextEnabled, nextMin, meetings);
    notify(
      nextEnabled
        ? `Recordatorios activados (${nextMin} min antes)`
        : "Recordatorios desactivados"
    );
  }

  // Auth
  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthErr("");
    setAuthLoading(true);
    try {
      const cleanEmail = authEmail.trim().toLowerCase();
      const passHash = await sha256(authPass);

      if (authMode === "register") {
        const { data: exists } = await supabase
          .from("users")
          .select("id")
          .eq("email", cleanEmail)
          .maybeSingle();
        if (exists) {
          setAuthErr("Ya existe una cuenta con ese correo.");
          setAuthLoading(false);
          return;
        }
        const { data: created, error } = await supabase
          .from("users")
          .insert({
            email: cleanEmail,
            password_hash: passHash,
            name: authName.trim() || "Owner",
            role: "Owner",
          })
          .select("id, name, email, role")
          .single();
        if (error || !created) {
          setAuthErr(error?.message || "No se pudo crear la cuenta.");
          setAuthLoading(false);
          return;
        }
        localStorage.setItem("atelier_user_v2", JSON.stringify(created));
        setUser(created);
      } else {
        const { data: found } = await supabase
          .from("users")
          .select("id, name, email, role, password_hash")
          .eq("email", cleanEmail)
          .maybeSingle();
        if (!found || found.password_hash !== passHash) {
          setAuthErr("Correo o contraseña incorrectos.");
          setAuthLoading(false);
          return;
        }
        const profile = { id: found.id, name: found.name, email: found.email, role: found.role };
        localStorage.setItem("atelier_user_v2", JSON.stringify(profile));
        setUser(profile);
      }
    } finally {
      setAuthLoading(false);
    }
  }

  function logout() {
    localStorage.removeItem("atelier_user_v2");
    setUser(null);
    setAuthPass("");
  }

  // Leads
  async function createLead(e: React.FormEvent) {
    e.preventDefault();
    const cleanEmail = leadForm.email.trim().toLowerCase();
    const cleanName =
      leadForm.full_name.trim() || leadForm.company.trim() || cleanEmail || "Untitled Lead";
    const { error } = await supabase.from("leads").insert({
      full_name: cleanName,
      email: cleanEmail,
      phone: leadForm.phone.trim() || null,
      company: leadForm.company.trim() || null,
      estimated_budget: leadForm.estimated_budget ? Number(leadForm.estimated_budget) : null,
      stage: leadForm.stage,
    });
    if (error) return notify(error.message);
    setShowAddLead(false);
    setLeadForm({
      full_name: "",
      email: "",
      phone: "",
      company: "",
      estimated_budget: "",
      stage: "New Lead",
    });
    notify("Lead guardado");
    loadAll();
  }

  async function updateLeadStage(id: string, stage: string) {
    await supabase
      .from("leads")
      .update({ stage, updated_at: new Date().toISOString() })
      .eq("id", id);
    loadAll();
  }

  async function deleteLead(id: string) {
    await supabase.from("leads").delete().eq("id", id);
    notify("Lead eliminado");
    loadAll();
  }

  async function convertLead(l: any) {
    await supabase.from("clients").insert({
      lead_id: l.id,
      full_name: l.full_name,
      email: l.email || "",
      phone: l.phone,
      company: l.company,
      contract_value: l.estimated_budget || 0,
      payment_status: "Pending",
    });
    await supabase.from("leads").update({ stage: "Won" }).eq("id", l.id);
    notify("Convertido a cliente");
    loadAll();
  }

  // Meetings
  async function createMeeting(e: React.FormEvent) {
    e.preventDefault();
    const start = new Date(`${meetingForm.date}T${meetingForm.time}:00`);
    const end = new Date(start.getTime() + 30 * 60000);
    await supabase.from("meetings").insert({
      title: `${meetingForm.title} — ${meetingForm.client_name || "Cliente"}`,
      client_name: meetingForm.client_name || "Cliente",
      client_email: meetingForm.client_email || "",
      start_time: start.toISOString(),
      end_time: end.toISOString(),
      status: "scheduled",
      location_type: "google_meet",
      manage_token: crypto.randomUUID().replace(/-/g, ""),
    });
    setShowAddMeeting(false);
    setMeetingForm({
      title: "Discovery Call",
      client_name: "",
      client_email: "",
      date: selectedDay,
      time: "10:00",
    });
    notify("Reunión agendada");
    loadAll();
  }

  async function updateMeetingStatus(id: string, status: string) {
    await supabase.from("meetings").update({ status }).eq("id", id);
    loadAll();
  }

  async function deleteMeeting(id: string) {
    await supabase.from("meetings").delete().eq("id", id);
    notify("Reunión eliminada");
    loadAll();
  }

  // Apple Notes CRUD (with auto-save)
  function selectNote(n: NoteRow) {
    setActiveNoteId(n.id);
    setNoteTitleDraft(n.title);
    setNoteBodyDraft(n.content);
    setNoteSaveState("saved");
    setMobileEditingNote(true);
  }

  async function createNewNote() {
    const { data, error } = await supabase
      .from("agency_notes")
      .insert({ title: "", content: "", is_pinned: false })
      .select("*")
      .single();
    if (error || !data) return notify("No se pudo crear la nota");
    const created = data as NoteRow;
    setNotes((prev) => [created, ...prev]);
    selectNote(created);
  }

  function scheduleNoteAutoSave(id: string, nextTitle: string, nextContent: string) {
    setNoteSaveState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      const nowIso = new Date().toISOString();
      await supabase
        .from("agency_notes")
        .update({ title: nextTitle, content: nextContent, updated_at: nowIso })
        .eq("id", id);
      setNotes((prev) =>
        prev.map((n) =>
          n.id === id ? { ...n, title: nextTitle, content: nextContent, updated_at: nowIso } : n
        )
      );
      setNoteSaveState("saved");
    }, 500);
  }

  async function togglePinNote(n: NoteRow) {
    const nextPinned = !n.is_pinned;
    await supabase
      .from("agency_notes")
      .update({ is_pinned: nextPinned, updated_at: new Date().toISOString() })
      .eq("id", n.id);
    loadAll();
  }

  async function deleteNote(id: string) {
    await supabase.from("agency_notes").delete().eq("id", id);
    if (activeNoteId === id) {
      setActiveNoteId(null);
      setNoteTitleDraft("");
      setNoteBodyDraft("");
      setMobileEditingNote(false);
    }
    notify("Nota eliminada");
    loadAll();
  }

  // Clients
  async function createClient(e: React.FormEvent) {
    e.preventDefault();
    await supabase.from("clients").insert({
      full_name: clientForm.full_name.trim() || clientForm.company.trim() || "Cliente",
      email: clientForm.email.trim(),
      company: clientForm.company.trim() || null,
      contract_value: Number(clientForm.contract_value) || 0,
      payment_status: clientForm.payment_status,
    });
    setShowAddClient(false);
    setClientForm({
      full_name: "",
      email: "",
      company: "",
      contract_value: "",
      payment_status: "Pending",
    });
    notify("Cliente agregado");
    loadAll();
  }

  async function deleteClient(id: string) {
    await supabase.from("clients").delete().eq("id", id);
    notify("Cliente eliminado");
    loadAll();
  }

  // Tasks
  async function addTask(e: React.FormEvent) {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    await supabase
      .from("tasks")
      .insert({ title: taskTitle.trim(), status: "Todo", priority: "Medium" });
    setTaskTitle("");
    loadAll();
  }

  async function toggleTask(tk: any) {
    await supabase
      .from("tasks")
      .update({ status: tk.status === "Done" ? "Todo" : "Done" })
      .eq("id", tk.id);
    loadAll();
  }

  async function deleteTask(id: string) {
    await supabase.from("tasks").delete().eq("id", id);
    loadAll();
  }

  // Stripe Payment Link
  async function createPaymentPage(e: React.FormEvent) {
    e.preventDefault();
    setPayLoading(true);
    try {
      await createStripePaymentLinkDirect({
        title: payForm.title,
        description: payForm.description,
        amount: Number(payForm.amount),
        currency: payForm.currency,
        billingType: payForm.billingType,
        billingInterval: payForm.billingType === "subscription" ? payForm.billingInterval : null,
      });
      setShowAddPay(false);
      setPayForm({
        title: "",
        description: "",
        amount: "",
        currency: "MXN",
        billingType: "subscription",
        billingInterval: "month",
      });
      notify("Link de Stripe creado");
      loadAll();
    } catch (err: any) {
      notify(err.message || "Error creando link");
    } finally {
      setPayLoading(false);
    }
  }

  async function saveAgencySettings(e: React.FormEvent) {
    e.preventDefault();
    const { data: row } = await supabase
      .from("agency_settings")
      .select("id")
      .limit(1)
      .maybeSingle();
    if (row) {
      await supabase
        .from("agency_settings")
        .update({ agency_name: agencyNameDraft })
        .eq("id", row.id);
      setAgencyName(agencyNameDraft);
      notify("Ajustes guardados");
    }
  }

  async function handleConnectStripe(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await connectStripeKey(stripeKeyInput);
      setStripeKeyInput("");
      notify(`Stripe conectado (${res.accountName})`);
      loadAll();
    } catch (err: any) {
      notify(err.message || "Llave inválida");
    }
  }

  if (!authReady) {
    return (
      <div
        style={{
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#98989d",
        }}
      >
        Cargando...
      </div>
    );
  }

  if (!user) {
    return (
      <div
        style={{
          minHeight: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 20,
        }}
      >
        <div style={{ width: "100%", maxWidth: 360 }}>
          <div style={{ textAlign: "center", marginBottom: 24 }}>
            <div
              className="brand-icon"
              style={{ width: 44, height: 44, borderRadius: 12, fontSize: 18, margin: "0 auto 12px" }}
            >
              A
            </div>
            <h1 style={{ fontSize: 20, fontWeight: 600 }}>
              {authMode === "register" ? t.createAcc : t.signIn}
            </h1>
            <p style={{ color: "#98989d", marginTop: 4, fontSize: 13 }}>
              Sincronizado directo con Supabase en Mac y iPhone.
            </p>
          </div>
          <form
            onSubmit={handleAuthSubmit}
            className="card card-pad"
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            {authErr && <div style={{ color: "#ff453a", fontSize: 12 }}>{authErr}</div>}
            {authMode === "register" && (
              <input
                className="input"
                required
                placeholder="Tu nombre"
                value={authName}
                onChange={(e) => setAuthName(e.target.value)}
              />
            )}
            <input
              className="input"
              type="email"
              required
              placeholder="tu@correo.com"
              value={authEmail}
              onChange={(e) => setAuthEmail(e.target.value)}
            />
            <input
              className="input"
              type="password"
              required
              minLength={6}
              placeholder="Contraseña"
              value={authPass}
              onChange={(e) => setAuthPass(e.target.value)}
            />
            <button
              type="submit"
              disabled={authLoading}
              className="btn btn-primary"
              style={{ height: 38, width: "100%" }}
            >
              {authLoading ? "..." : authMode === "register" ? t.createAcc : t.signIn}
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === "login" ? "register" : "login");
                setAuthErr("");
              }}
              style={{
                background: "none",
                border: "none",
                color: "#0a84ff",
                fontSize: 12,
                cursor: "pointer",
                marginTop: 4,
              }}
            >
              {authMode === "login" ? "Crear cuenta nueva" : "Ya tengo cuenta"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const selectedStripeTotals = stripeRev.converted?.[revCurrency] || {
    grossRevenue: 0,
    availableBalance: 0,
    pendingBalance: 0,
  };
  const totalRevenue = stripeRev.connected
    ? selectedStripeTotals.grossRevenue
    : clients.reduce((s, c) => s + (Number(c.contract_value) || 0), 0);
  const wonCount = leads.filter((l) => l.stage === "Won").length;
  const convRate = leads.length ? Math.round((wonCount / leads.length) * 100) : 0;

  // Calendar grid math
  const calYear = calMonth.getFullYear();
  const calMon = calMonth.getMonth();
  const firstDow = new Date(calYear, calMon, 1).getDay();
  const daysInMon = new Date(calYear, calMon + 1, 0).getDate();
  const selectedDayMeetings = meetings.filter((m) =>
    String(m.start_time || "").slice(0, 10) === selectedDay
  );

  // Notes filtered
  const filteredNotes = notes.filter((n) => {
    const q = noteSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (n.title || "").toLowerCase().includes(q) ||
      (n.content || "").toLowerCase().includes(q)
    );
  });
  const activeNote = notes.find((n) => n.id === activeNoteId) || null;

  const navItems: Array<{ id: TabId; label: string; icon: any }> = [
    { id: "overview", label: t.overview, icon: LayoutGrid },
    { id: "leads", label: t.leads, icon: Users },
    { id: "meetings", label: t.meetings, icon: Calendar },
    { id: "notes", label: t.notes, icon: FileText },
    { id: "clients", label: t.clients, icon: Briefcase },
    { id: "payments", label: t.payments, icon: CreditCard },
    { id: "tasks", label: t.tasks, icon: CheckSquare },
    { id: "settings", label: t.settings, icon: Settings },
  ];

  const mobileTabs: TabId[] = ["overview", "leads", "meetings", "notes", "payments", "clients"];

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-icon">{agencyName.charAt(0).toUpperCase()}</div>
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {agencyName}
          </span>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`nav-item ${tab === item.id ? "active" : ""}`}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis" }}>
              {user.name}
            </div>
            <div style={{ fontSize: 11, color: "#98989d" }}>{user.role}</div>
          </div>
          <div style={{ display: "flex", gap: 4 }}>
            <button
              className="btn btn-sm"
              onClick={() => {
                const next = locale === "es" ? "en" : "es";
                setLocale(next);
                localStorage.setItem("atelier_lang", next);
              }}
            >
              {locale.toUpperCase()}
            </button>
            <button className="btn btn-sm" onClick={logout} title={t.signOut}>
              <LogOut size={13} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="main-wrap">
        <header className="mobile-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
            <div className="brand-icon">{agencyName.charAt(0).toUpperCase()}</div>
            <span>{agencyName}</span>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn btn-sm" onClick={() => setTab("tasks")}>
              <CheckSquare size={13} />
            </button>
            <button className="btn btn-sm" onClick={() => loadAll()}>
              <RefreshCw size={13} />
            </button>
            <button className="btn btn-sm" onClick={() => setTab("settings")}>
              <Settings size={13} />
            </button>
          </div>
        </header>

        <div className="main-scroll">
          <div className="container">
            {/* OVERVIEW */}
            {tab === "overview" && (
              <>
                <div className="page-header">
                  <div>
                    <h1 className="page-title">{t.overview}</h1>
                    <p className="page-sub">Supabase Live Sync · {user.name}</p>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      className="btn"
                      onClick={() => {
                        setTab("meetings");
                        setMeetingForm((p) => ({ ...p, date: todayStr }));
                        setShowAddMeeting(true);
                      }}
                    >
                      <Calendar size={14} /> {t.newMeeting}
                    </button>
                    <button
                      className="btn btn-primary"
                      onClick={() => {
                        setTab("leads");
                        setShowAddLead(true);
                      }}
                    >
                      <Plus size={14} /> {t.newLead}
                    </button>
                  </div>
                </div>

                <div className="card">
                  <div className="metrics-grid">
                    <div className="metric-cell">
                      <div className="metric-label">{t.leads}</div>
                      <div className="metric-val">{leads.length}</div>
                    </div>
                    <div className="metric-cell">
                      <div className="metric-label">{t.meetings}</div>
                      <div className="metric-val">
                        {meetings.filter((m) => m.status === "scheduled").length}
                      </div>
                    </div>
                    <div className="metric-cell">
                      <div className="metric-label">Conv.</div>
                      <div className="metric-val">{convRate}%</div>
                    </div>
                    <div className="metric-cell">
                      <div className="metric-label">{t.clients}</div>
                      <div className="metric-val">{clients.length}</div>
                    </div>
                    <div className="metric-cell">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 6,
                        }}
                      >
                        <span className="metric-label">
                          {stripeRev.connected ? "Stripe Revenue" : "Revenue"}
                        </span>
                        {stripeRev.connected && (
                          <div className="segmented" style={{ padding: 2 }}>
                            <button
                              style={{ padding: "2px 6px", fontSize: 10 }}
                              className={revCurrency === "MXN" ? "active" : ""}
                              onClick={() => {
                                setRevCurrency("MXN");
                                localStorage.setItem("atelier_rev_curr", "MXN");
                              }}
                            >
                              MXN
                            </button>
                            <button
                              style={{ padding: "2px 6px", fontSize: 10 }}
                              className={revCurrency === "USD" ? "active" : ""}
                              onClick={() => {
                                setRevCurrency("USD");
                                localStorage.setItem("atelier_rev_curr", "USD");
                              }}
                            >
                              USD
                            </button>
                          </div>
                        )}
                      </div>
                      <div className="metric-val">
                        ${totalRevenue.toLocaleString()}{" "}
                        <span style={{ fontSize: 12, color: "#98989d", fontWeight: 500 }}>
                          {stripeRev.connected ? revCurrency : ""}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="two-col">
                  <div className="card">
                    <div className="row-item" style={{ fontWeight: 600 }}>
                      {t.meetings}
                    </div>
                    {meetings.length === 0 ? (
                      <div style={{ padding: 28, textAlign: "center", color: "#98989d" }}>
                        {t.emptyMeetings}
                      </div>
                    ) : (
                      meetings.slice(0, 5).map((m) => (
                        <div key={m.id} className="row-item">
                          <div>
                            <div style={{ fontWeight: 500 }}>{m.title}</div>
                            <div style={{ fontSize: 11, color: "#98989d" }}>
                              {new Date(m.start_time).toLocaleString()}
                            </div>
                          </div>
                          <span className="badge">{m.status}</span>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="card">
                    <div className="row-item" style={{ fontWeight: 600 }}>
                      {t.leads}
                    </div>
                    {leads.length === 0 ? (
                      <div style={{ padding: 28, textAlign: "center", color: "#98989d" }}>
                        {t.emptyLeads}
                      </div>
                    ) : (
                      leads.slice(0, 5).map((l) => (
                        <div key={l.id} className="row-item">
                          <div>
                            <div style={{ fontWeight: 500 }}>{l.full_name}</div>
                            <div style={{ fontSize: 11, color: "#98989d" }}>
                              {l.company || l.email || "—"}
                            </div>
                          </div>
                          <span className="badge">{l.stage}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </>
            )}

            {/* LEADS */}
            {tab === "leads" && (
              <>
                <div className="page-header">
                  <div>
                    <h1 className="page-title">{t.leads}</h1>
                    <p className="page-sub">{leads.length} total</p>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <div className="segmented">
                      <button
                        className={leadView === "board" ? "active" : ""}
                        onClick={() => setLeadView("board")}
                      >
                        Board
                      </button>
                      <button
                        className={leadView === "list" ? "active" : ""}
                        onClick={() => setLeadView("list")}
                      >
                        List
                      </button>
                    </div>
                    <button className="btn btn-primary" onClick={() => setShowAddLead(true)}>
                      <Plus size={14} /> {t.newLead}
                    </button>
                  </div>
                </div>

                {leadView === "board" ? (
                  <div className="kanban">
                    {LEAD_STAGES.map((stage) => {
                      const items = leads.filter((l) => l.stage === stage);
                      return (
                        <div key={stage} className="kanban-col">
                          <div className="kanban-head">
                            <span>{stage}</span>
                            <span style={{ color: "#98989d" }}>{items.length}</span>
                          </div>
                          <div className="kanban-body">
                            {items.map((l) => (
                              <div key={l.id} className="kanban-card">
                                <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                                  <span style={{ fontWeight: 500 }}>{l.full_name}</span>
                                  <button
                                    className="btn btn-sm btn-danger"
                                    style={{ height: 22, padding: "0 5px" }}
                                    onClick={() => deleteLead(l.id)}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                                {l.company && (
                                  <div style={{ fontSize: 11, color: "#98989d", marginTop: 2 }}>
                                    {l.company}
                                  </div>
                                )}
                                <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                                  <select
                                    className="select"
                                    style={{ height: 26, fontSize: 11, padding: "0 6px" }}
                                    value={l.stage}
                                    onChange={(e) => updateLeadStage(l.id, e.target.value)}
                                  >
                                    {LEAD_STAGES.map((st) => (
                                      <option key={st} value={st}>
                                        {st}
                                      </option>
                                    ))}
                                  </select>
                                  {l.stage !== "Won" && (
                                    <button
                                      className="btn btn-sm"
                                      style={{ height: 26 }}
                                      onClick={() => convertLead(l)}
                                    >
                                      Won
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="card">
                    {leads.length === 0 ? (
                      <div style={{ padding: 32, textAlign: "center", color: "#98989d" }}>
                        {t.emptyLeads}
                      </div>
                    ) : (
                      leads.map((l) => (
                        <div key={l.id} className="row-item">
                          <div>
                            <div style={{ fontWeight: 500 }}>{l.full_name}</div>
                            <div style={{ fontSize: 11, color: "#98989d" }}>
                              {l.company || l.email || "—"}
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <select
                              className="select"
                              style={{ width: 140, height: 28, fontSize: 12 }}
                              value={l.stage}
                              onChange={(e) => updateLeadStage(l.id, e.target.value)}
                            >
                              {LEAD_STAGES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                            <button
                              className="btn btn-sm btn-danger"
                              onClick={() => deleteLead(l.id)}
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}

            {/* MEETINGS — CALENDAR VIEW + REMINDERS */}
            {tab === "meetings" && (
              <>
                <div className="page-header">
                  <div>
                    <h1 className="page-title">{t.meetings}</h1>
                    <p className="page-sub">
                      {calMonth.toLocaleString(locale === "es" ? "es-MX" : "en-US", {
                        month: "long",
                        year: "numeric",
                      })}
                    </p>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                    <button
                      className={`btn btn-sm ${remindersEnabled ? "btn-primary" : ""}`}
                      onClick={() => toggleReminders(!remindersEnabled)}
                    >
                      {remindersEnabled ? <Bell size={13} /> : <BellOff size={13} />}
                      {remindersEnabled ? t.remindersOn : t.remindersOff}
                    </button>
                    {remindersEnabled && (
                      <select
                        className="select"
                        style={{ width: 112, height: 28, fontSize: 12 }}
                        value={reminderMinutes}
                        onChange={(e) => toggleReminders(true, Number(e.target.value))}
                      >
                        <option value={15}>15 min antes</option>
                        <option value={30}>30 min antes</option>
                        <option value={60}>1 hora antes</option>
                      </select>
                    )}
                    <button
                      className="btn btn-primary"
                      onClick={() => {
                        setMeetingForm((p) => ({ ...p, date: selectedDay }));
                        setShowAddMeeting(true);
                      }}
                    >
                      <Plus size={14} /> {t.newMeeting}
                    </button>
                  </div>
                </div>

                {/* Month Calendar Card */}
                <div className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div style={{ fontWeight: 600, fontSize: 15, textTransform: "capitalize" }}>
                      {calMonth.toLocaleString(locale === "es" ? "es-MX" : "en-US", {
                        month: "long",
                        year: "numeric",
                      })}
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          const now = new Date();
                          setCalMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                          setSelectedDay(todayStr);
                        }}
                      >
                        {t.today}
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => setCalMonth(new Date(calYear, calMon - 1, 1))}
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => setCalMonth(new Date(calYear, calMon + 1, 1))}
                      >
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>

                  <div className="cal-grid">
                    {(locale === "es"
                      ? ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"]
                      : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
                    ).map((d) => (
                      <div key={d} className="cal-dow">
                        {d}
                      </div>
                    ))}
                    {Array.from({ length: firstDow }).map((_, i) => (
                      <div key={`empty-${i}`} />
                    ))}
                    {Array.from({ length: daysInMon }).map((_, idx) => {
                      const dayNum = idx + 1;
                      const dStr = `${calYear}-${String(calMon + 1).padStart(2, "0")}-${String(
                        dayNum
                      ).padStart(2, "0")}`;
                      const dayMtgs = meetings.filter(
                        (m) => String(m.start_time || "").slice(0, 10) === dStr
                      );
                      return (
                        <button
                          key={dStr}
                          onClick={() => setSelectedDay(dStr)}
                          className={`cal-day ${dStr === selectedDay ? "selected" : ""} ${
                            dStr === todayStr ? "today" : ""
                          }`}
                        >
                          <span className="cal-num">{dayNum}</span>
                          {dayMtgs.slice(0, 2).map((m) => (
                            <span key={m.id} className="cal-pill">
                              {new Date(m.start_time).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}{" "}
                              {m.client_name}
                            </span>
                          ))}
                          {dayMtgs.length > 2 && (
                            <span style={{ fontSize: 10, color: "#98989d" }}>
                              +{dayMtgs.length - 2}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Day Agenda */}
                <div className="card">
                  <div className="row-item" style={{ fontWeight: 600 }}>
                    <span>{selectedDay}</span>
                    <button
                      className="btn btn-sm"
                      onClick={() => {
                        setMeetingForm((p) => ({ ...p, date: selectedDay }));
                        setShowAddMeeting(true);
                      }}
                    >
                      <Plus size={12} /> {t.newMeeting}
                    </button>
                  </div>
                  {selectedDayMeetings.length === 0 ? (
                    <div style={{ padding: 28, textAlign: "center", color: "#98989d" }}>
                      {t.emptyMeetings}
                    </div>
                  ) : (
                    selectedDayMeetings.map((m) => (
                      <div key={m.id} className="row-item">
                        <div>
                          <div style={{ fontWeight: 500 }}>{m.title}</div>
                          <div style={{ fontSize: 11, color: "#98989d" }}>
                            {new Date(m.start_time).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}{" "}
                            · {m.status}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          {m.status !== "completed" && (
                            <button
                              className="btn btn-sm"
                              onClick={() => updateMeetingStatus(m.id, "completed")}
                            >
                              ✓
                            </button>
                          )}
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={() => deleteMeeting(m.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {/* APPLE NOTES */}
            {tab === "notes" && (
              <>
                <div className="page-header">
                  <div>
                    <h1 className="page-title">{t.notes}</h1>
                    <p className="page-sub">{notes.length} notas sincronizadas</p>
                  </div>
                  <button className="btn btn-primary" onClick={createNewNote}>
                    <Plus size={14} /> {t.newNote}
                  </button>
                </div>

                <div className={`notes-layout ${mobileEditingNote ? "editing" : ""}`}>
                  {/* Left: Notes list */}
                  <div className="notes-list-pane">
                    <div style={{ padding: 10, borderBottom: "1px solid var(--border)" }}>
                      <input
                        className="input"
                        style={{ height: 32 }}
                        placeholder="Buscar notas..."
                        value={noteSearch}
                        onChange={(e) => setNoteSearch(e.target.value)}
                      />
                    </div>
                    <div className="notes-list-scroll">
                      {filteredNotes.length === 0 ? (
                        <div style={{ padding: 24, textAlign: "center", color: "#98989d" }}>
                          {t.emptyNotes}
                        </div>
                      ) : (
                        filteredNotes.map((n) => (
                          <button
                            key={n.id}
                            onClick={() => selectNote(n)}
                            className={`note-row ${activeNoteId === n.id ? "active" : ""}`}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "center",
                                gap: 6,
                              }}
                            >
                              <span
                                style={{
                                  fontWeight: 600,
                                  fontSize: 13,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {n.title || "Nueva Nota"}
                              </span>
                              {n.is_pinned && <Pin size={11} color="#ffd60a" />}
                            </div>
                            <div
                              style={{
                                fontSize: 11,
                                color: "#98989d",
                                marginTop: 3,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {new Date(n.updated_at).toLocaleDateString()} ·{" "}
                              {n.content || "Sin texto adicional"}
                            </div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Right: Apple Notes Editor */}
                  <div className="notes-editor-pane">
                    {activeNote ? (
                      <>
                        <div
                          style={{
                            padding: "10px 16px",
                            borderBottom: "1px solid var(--border)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <button
                              className="btn btn-sm"
                              onClick={() => setMobileEditingNote(false)}
                            >
                              <ArrowLeft size={13} /> {t.notes}
                            </button>
                            <span style={{ fontSize: 11, color: "#98989d" }}>
                              {noteSaveState === "saving"
                                ? "Guardando..."
                                : noteSaveState === "saved"
                                ? "Guardado"
                                : ""}
                            </span>
                          </div>
                          <div style={{ display: "flex", gap: 6 }}>
                            <button
                              className="btn btn-sm"
                              onClick={() => togglePinNote(activeNote)}
                              title="Fijar nota"
                            >
                              <Pin
                                size={13}
                                color={activeNote.is_pinned ? "#ffd60a" : "#98989d"}
                              />
                            </button>
                            <button
                              className="btn btn-sm btn-danger"
                              onClick={() => deleteNote(activeNote.id)}
                              title="Eliminar nota"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        <input
                          className="note-title-input"
                          placeholder="Título de la nota"
                          value={noteTitleDraft}
                          onChange={(e) => {
                            const val = e.target.value;
                            setNoteTitleDraft(val);
                            scheduleNoteAutoSave(activeNote.id, val, noteBodyDraft);
                          }}
                        />
                        <textarea
                          className="note-body-input"
                          placeholder="Empieza a escribir..."
                          value={noteBodyDraft}
                          onChange={(e) => {
                            const val = e.target.value;
                            setNoteBodyDraft(val);
                            scheduleNoteAutoSave(activeNote.id, noteTitleDraft, val);
                          }}
                        />
                      </>
                    ) : (
                      <div
                        style={{
                          flex: 1,
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#98989d",
                          gap: 10,
                        }}
                      >
                        <FileText size={28} opacity={0.4} />
                        <span>Selecciona o crea una nota</span>
                        <button className="btn btn-primary" onClick={createNewNote}>
                          <Plus size={14} /> {t.newNote}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* CLIENTS */}
            {tab === "clients" && (
              <>
                <div className="page-header">
                  <div>
                    <h1 className="page-title">{t.clients}</h1>
                  </div>
                  <button className="btn btn-primary" onClick={() => setShowAddClient(true)}>
                    <Plus size={14} /> {t.newClient}
                  </button>
                </div>
                <div className="card">
                  {clients.length === 0 ? (
                    <div style={{ padding: 32, textAlign: "center", color: "#98989d" }}>
                      {t.emptyClients}
                    </div>
                  ) : (
                    clients.map((c) => (
                      <div key={c.id} className="row-item">
                        <div>
                          <div style={{ fontWeight: 500 }}>{c.company || c.full_name}</div>
                          <div style={{ fontSize: 11, color: "#98989d" }}>
                            {c.full_name} · {c.payment_status}
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                          <span style={{ fontWeight: 600 }}>
                            ${Number(c.contract_value || 0).toLocaleString()}
                          </span>
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={() => deleteClient(c.id)}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {/* PAYMENTS */}
            {tab === "payments" && (
              <>
                <div className="page-header">
                  <div>
                    <h1 className="page-title">{t.payments}</h1>
                    <p className="page-sub">
                      Stripe Subscriptions &amp; One-Time Links (MXN, USD, EUR...)
                    </p>
                  </div>
                  {stripeRev.connected ? (
                    <button className="btn btn-primary" onClick={() => setShowAddPay(true)}>
                      <Plus size={14} /> {t.newPayment}
                    </button>
                  ) : (
                    <button className="btn btn-primary" onClick={() => setTab("settings")}>
                      Conectar Stripe
                    </button>
                  )}
                </div>
                <div className="card">
                  {paymentLinks.length === 0 ? (
                    <div style={{ padding: 32, textAlign: "center", color: "#98989d" }}>
                      {t.emptyPayments}
                    </div>
                  ) : (
                    paymentLinks.map((pl) => (
                      <div key={pl.id} className="row-item" style={{ flexWrap: "wrap" }}>
                        <div>
                          <div
                            style={{
                              fontWeight: 500,
                              textDecoration: pl.is_active ? "none" : "line-through",
                            }}
                          >
                            {pl.title}
                          </div>
                          <div style={{ fontSize: 11, color: "#98989d" }}>
                            ${Number(pl.amount).toLocaleString()} {pl.currency} ·{" "}
                            {pl.billing_type === "subscription"
                              ? `/${pl.billing_interval}`
                              : "One-time"}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            className="btn btn-sm"
                            onClick={() => {
                              navigator.clipboard.writeText(pl.url);
                              notify("URL copiada");
                            }}
                          >
                            <Copy size={12} />
                          </button>
                          <a className="btn btn-sm" href={pl.url} target="_blank" rel="noreferrer">
                            <ExternalLink size={12} />
                          </a>
                          <button
                            className="btn btn-sm"
                            onClick={async () => {
                              await toggleOrDeletePaymentLink(
                                pl.id,
                                pl.stripe_payment_link_id,
                                pl.is_active ? "deactivate" : "activate"
                              );
                              loadAll();
                            }}
                          >
                            {pl.is_active ? "Off" : "On"}
                          </button>
                          <button
                            className="btn btn-sm btn-danger"
                            onClick={async () => {
                              await toggleOrDeletePaymentLink(
                                pl.id,
                                pl.stripe_payment_link_id,
                                "delete"
                              );
                              notify("Link eliminado");
                              loadAll();
                            }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {/* TASKS */}
            {tab === "tasks" && (
              <>
                <div className="page-header">
                  <h1 className="page-title">{t.tasks}</h1>
                </div>
                <form onSubmit={addTask} className="card card-pad" style={{ display: "flex", gap: 8 }}>
                  <input
                    className="input"
                    placeholder="Nueva tarea..."
                    value={taskTitle}
                    onChange={(e) => setTaskTitle(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary">
                    <Plus size={14} />
                  </button>
                </form>
                <div className="card">
                  {tasks.length === 0 ? (
                    <div style={{ padding: 32, textAlign: "center", color: "#98989d" }}>
                      {t.emptyTasks}
                    </div>
                  ) : (
                    tasks.map((tk) => (
                      <div key={tk.id} className="row-item">
                        <button
                          onClick={() => toggleTask(tk)}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            background: "none",
                            border: "none",
                            color: "#fff",
                            cursor: "pointer",
                          }}
                        >
                          {tk.status === "Done" ? (
                            <CheckCircle2 size={16} color="#0a84ff" />
                          ) : (
                            <Circle size={16} color="#98989d" />
                          )}
                          <span
                            style={{
                              textDecoration: tk.status === "Done" ? "line-through" : "none",
                              color: tk.status === "Done" ? "#98989d" : "#fff",
                            }}
                          >
                            {tk.title}
                          </span>
                        </button>
                        <button className="btn btn-sm btn-danger" onClick={() => deleteTask(tk.id)}>
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}

            {/* SETTINGS */}
            {tab === "settings" && (
              <>
                <div className="page-header">
                  <h1 className="page-title">{t.settings}</h1>
                </div>

                {/* Notifications Card */}
                <div className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ fontWeight: 600 }}>Notificaciones de Reuniones (Mac &amp; iPhone)</div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <span style={{ color: "#98989d", fontSize: 12 }}>
                      Recibe recordatorios nativos antes de cada reunión.
                    </span>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <select
                        className="select"
                        style={{ width: 125, height: 30, fontSize: 12 }}
                        value={reminderMinutes}
                        onChange={(e) => toggleReminders(remindersEnabled, Number(e.target.value))}
                      >
                        <option value={15}>15 min antes</option>
                        <option value={30}>30 min antes</option>
                        <option value={60}>1 hora antes</option>
                      </select>
                      <button
                        type="button"
                        className={`btn btn-sm ${remindersEnabled ? "btn-primary" : ""}`}
                        onClick={() => toggleReminders(!remindersEnabled)}
                      >
                        {remindersEnabled ? "Activado" : "Desactivado"}
                      </button>
                    </div>
                  </div>
                </div>

                <form
                  onSubmit={saveAgencySettings}
                  className="card card-pad"
                  style={{ display: "flex", flexDirection: "column", gap: 10 }}
                >
                  <div style={{ fontWeight: 600 }}>Agencia / Idioma</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      className="input"
                      value={agencyNameDraft}
                      onChange={(e) => setAgencyNameDraft(e.target.value)}
                      placeholder="Nombre de agencia"
                    />
                    <button type="submit" className="btn btn-primary">
                      Guardar
                    </button>
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                    <button
                      type="button"
                      className={`btn ${locale === "es" ? "btn-primary" : ""}`}
                      onClick={() => {
                        setLocale("es");
                        localStorage.setItem("atelier_lang", "es");
                      }}
                    >
                      Español
                    </button>
                    <button
                      type="button"
                      className={`btn ${locale === "en" ? "btn-primary" : ""}`}
                      onClick={() => {
                        setLocale("en");
                        localStorage.setItem("atelier_lang", "en");
                      }}
                    >
                      English
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={logout}
                      style={{ marginLeft: "auto" }}
                    >
                      <LogOut size={13} /> {t.signOut}
                    </button>
                  </div>
                </form>

                <div className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ fontWeight: 600 }}>Stripe Revenue</div>
                  {stripeRev.connected ? (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span>
                            {stripeRev.accountName} ·{" "}
                            <strong>
                              ${selectedStripeTotals.grossRevenue.toLocaleString()} {revCurrency}
                            </strong>
                          </span>
                          <div className="segmented" style={{ padding: 2 }}>
                            <button
                              type="button"
                              style={{ padding: "2px 8px", fontSize: 11 }}
                              className={revCurrency === "MXN" ? "active" : ""}
                              onClick={() => {
                                setRevCurrency("MXN");
                                localStorage.setItem("atelier_rev_curr", "MXN");
                              }}
                            >
                              MXN
                            </button>
                            <button
                              type="button"
                              style={{ padding: "2px 8px", fontSize: 11 }}
                              className={revCurrency === "USD" ? "active" : ""}
                              onClick={() => {
                                setRevCurrency("USD");
                                localStorage.setItem("atelier_rev_curr", "USD");
                              }}
                            >
                              USD
                            </button>
                          </div>
                        </div>
                        <div style={{ fontSize: 11, color: "#98989d", marginTop: 4 }}>
                          Disponible: ${selectedStripeTotals.availableBalance.toLocaleString()}{" "}
                          {revCurrency} · Pendiente: $
                          {selectedStripeTotals.pendingBalance.toLocaleString()} {revCurrency} · 1
                          USD = {stripeRev.usdToMxnRate || 20} MXN
                        </div>
                      </div>
                      <button
                        className="btn btn-danger"
                        onClick={async () => {
                          await disconnectStripeKey();
                          notify("Stripe desconectado");
                          loadAll();
                        }}
                      >
                        Desconectar
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleConnectStripe} style={{ display: "flex", gap: 8 }}>
                      <input
                        className="input"
                        type="password"
                        required
                        placeholder="sk_live_... o rk_live_..."
                        value={stripeKeyInput}
                        onChange={(e) => setStripeKeyInput(e.target.value)}
                      />
                      <button type="submit" className="btn btn-primary">
                        Conectar
                      </button>
                    </form>
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Mobile Bottom Tab Bar */}
        <nav className="mobile-tabs">
          {mobileTabs.map((tid) => {
            const item = navItems.find((n) => n.id === tid)!;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`mobile-tab ${tab === item.id ? "active" : ""}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Add Lead Modal */}
      {showAddLead && (
        <div className="modal-backdrop" onClick={() => setShowAddLead(false)}>
          <form className="modal-box" onSubmit={createLead} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <strong>{t.newLead}</strong>
              <button
                type="button"
                onClick={() => setShowAddLead(false)}
                style={{ background: "none", border: "none", color: "#98989d" }}
              >
                <X size={16} />
              </button>
            </div>
            <input
              className="input"
              placeholder="Nombre (opcional)"
              value={leadForm.full_name}
              onChange={(e) => setLeadForm({ ...leadForm, full_name: e.target.value })}
            />
            <input
              className="input"
              type="email"
              placeholder="Correo (opcional)"
              value={leadForm.email}
              onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })}
            />
            <input
              className="input"
              placeholder="Empresa (opcional)"
              value={leadForm.company}
              onChange={(e) => setLeadForm({ ...leadForm, company: e.target.value })}
            />
            <input
              className="input"
              type="number"
              placeholder="Presupuesto (opcional)"
              value={leadForm.estimated_budget}
              onChange={(e) => setLeadForm({ ...leadForm, estimated_budget: e.target.value })}
            />
            <button type="submit" className="btn btn-primary" style={{ height: 36 }}>
              Guardar
            </button>
          </form>
        </div>
      )}

      {/* Add Meeting Modal */}
      {showAddMeeting && (
        <div className="modal-backdrop" onClick={() => setShowAddMeeting(false)}>
          <form className="modal-box" onSubmit={createMeeting} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <strong>{t.newMeeting}</strong>
              <button
                type="button"
                onClick={() => setShowAddMeeting(false)}
                style={{ background: "none", border: "none", color: "#98989d" }}
              >
                <X size={16} />
              </button>
            </div>
            <input
              className="input"
              placeholder="Título"
              value={meetingForm.title}
              onChange={(e) => setMeetingForm({ ...meetingForm, title: e.target.value })}
            />
            <input
              className="input"
              placeholder="Cliente"
              value={meetingForm.client_name}
              onChange={(e) => setMeetingForm({ ...meetingForm, client_name: e.target.value })}
            />
            <input
              className="input"
              type="date"
              value={meetingForm.date}
              onChange={(e) => setMeetingForm({ ...meetingForm, date: e.target.value })}
            />
            <input
              className="input"
              type="time"
              value={meetingForm.time}
              onChange={(e) => setMeetingForm({ ...meetingForm, time: e.target.value })}
            />
            <button type="submit" className="btn btn-primary" style={{ height: 36 }}>
              Agendar
            </button>
          </form>
        </div>
      )}

      {/* Add Client Modal */}
      {showAddClient && (
        <div className="modal-backdrop" onClick={() => setShowAddClient(false)}>
          <form className="modal-box" onSubmit={createClient} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <strong>{t.newClient}</strong>
              <button
                type="button"
                onClick={() => setShowAddClient(false)}
                style={{ background: "none", border: "none", color: "#98989d" }}
              >
                <X size={16} />
              </button>
            </div>
            <input
              className="input"
              placeholder="Nombre"
              value={clientForm.full_name}
              onChange={(e) => setClientForm({ ...clientForm, full_name: e.target.value })}
            />
            <input
              className="input"
              placeholder="Empresa"
              value={clientForm.company}
              onChange={(e) => setClientForm({ ...clientForm, company: e.target.value })}
            />
            <input
              className="input"
              type="number"
              placeholder="Valor del contrato"
              value={clientForm.contract_value}
              onChange={(e) => setClientForm({ ...clientForm, contract_value: e.target.value })}
            />
            <select
              className="select"
              value={clientForm.payment_status}
              onChange={(e) => setClientForm({ ...clientForm, payment_status: e.target.value })}
            >
              {PAYMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <button type="submit" className="btn btn-primary" style={{ height: 36 }}>
              Guardar
            </button>
          </form>
        </div>
      )}

      {/* Add Stripe Payment Link Modal */}
      {showAddPay && (
        <div className="modal-backdrop" onClick={() => setShowAddPay(false)}>
          <form
            className="modal-box"
            onSubmit={createPaymentPage}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <strong>Stripe Payment Link</strong>
              <button
                type="button"
                onClick={() => setShowAddPay(false)}
                style={{ background: "none", border: "none", color: "#98989d" }}
              >
                <X size={16} />
              </button>
            </div>
            <div className="segmented" style={{ width: "100%" }}>
              <button
                type="button"
                style={{ flex: 1 }}
                className={payForm.billingType === "subscription" ? "active" : ""}
                onClick={() => setPayForm({ ...payForm, billingType: "subscription" })}
              >
                Suscripción
              </button>
              <button
                type="button"
                style={{ flex: 1 }}
                className={payForm.billingType === "one_time" ? "active" : ""}
                onClick={() => setPayForm({ ...payForm, billingType: "one_time" })}
              >
                Pago Único
              </button>
            </div>
            <input
              className="input"
              required
              placeholder="Nombre del plan o servicio"
              value={payForm.title}
              onChange={(e) => setPayForm({ ...payForm, title: e.target.value })}
            />
            <input
              className="input"
              type="number"
              step="0.01"
              required
              placeholder="Monto"
              value={payForm.amount}
              onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
            />
            <select
              className="select"
              value={payForm.currency}
              onChange={(e) => setPayForm({ ...payForm, currency: e.target.value })}
            >
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
            {payForm.billingType === "subscription" && (
              <select
                className="select"
                value={payForm.billingInterval}
                onChange={(e) =>
                  setPayForm({ ...payForm, billingInterval: e.target.value as any })
                }
              >
                <option value="month">Mensual</option>
                <option value="year">Anual</option>
                <option value="week">Semanal</option>
              </select>
            )}
            <button type="submit" disabled={payLoading} className="btn btn-primary" style={{ height: 36 }}>
              {payLoading ? "Creando..." : "Generar Link"}
            </button>
          </form>
        </div>
      )}

      {toastMsg && <div className="toast">{toastMsg}</div>}
    </div>
  );
}
