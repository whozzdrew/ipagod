import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  LayoutGrid, Users, Calendar, Briefcase, CreditCard, CheckSquare, FileText, Settings,
  Plus, Trash2, Copy, ExternalLink, CheckCircle2, Circle, LogOut, X, RefreshCw,
  ChevronLeft, ChevronRight, Bell, BellOff, Pin, ArrowLeft, Search,
  MessageSquare, Send, Receipt, Printer, Play, Pause, RotateCcw,
} from "lucide-react";
import {
  supabase, sha256, LEAD_STAGES, CURRENCIES, PAYMENT_STATUSES,
  connectStripeKey, disconnectStripeKey, fetchStripeRevenue,
  createStripePaymentLinkDirect, toggleOrDeletePaymentLink,
} from "./supabase";
import { sendAssistantMessage, type ChatMessage } from "./ai";

type TabId = "overview" | "assistant" | "leads" | "meetings" | "notes" | "clients" | "payments" | "invoices" | "tasks" | "settings";
type Locale = "es" | "en";

const DICT = {
  es: {
    overview: "Resumen", assistant: "Asistente", leads: "Prospectos", meetings: "Calendario", notes: "Notas",
    clients: "Clientes", payments: "Pagos", invoices: "Facturas", tasks: "Tareas", settings: "Ajustes",
    newLead: "Nuevo prospecto", newMeeting: "Agendar", newClient: "Nuevo cliente",
    newPayment: "Nuevo link", newInvoice: "Nueva factura", newNote: "Nueva nota", signIn: "Iniciar sesión",
    createAcc: "Crear cuenta", signOut: "Salir", emptyLeads: "Aún no hay prospectos.",
    emptyMeetings: "Sin reuniones este día.", emptyClients: "Aún no hay clientes.",
    emptyPayments: "No hay links de pago.", emptyInvoices: "Aún no hay facturas.", emptyTasks: "No hay tareas.", emptyNotes: "Sin notas",
    today: "Hoy", remindersOn: "Recordatorios", remindersOff: "Recordatorios",
  },
  en: {
    overview: "Overview", assistant: "Assistant", leads: "Leads", meetings: "Calendar", notes: "Notes",
    clients: "Clients", payments: "Payments", invoices: "Invoices", tasks: "Tasks", settings: "Settings",
    newLead: "New lead", newMeeting: "Schedule", newClient: "New client",
    newPayment: "New link", newInvoice: "New invoice", newNote: "New note", signIn: "Sign in",
    createAcc: "Create account", signOut: "Sign out", emptyLeads: "No leads yet.",
    emptyMeetings: "No meetings this day.", emptyClients: "No clients yet.",
    emptyPayments: "No payment links.", emptyInvoices: "No invoices yet.", emptyTasks: "No tasks.", emptyNotes: "No notes",
    today: "Today", remindersOn: "Reminders", remindersOff: "Reminders",
  },
} as const;

interface UserProfile { id: string; name: string; email: string; role: string }
interface NoteRow { id: string; title: string; content: string; is_pinned: boolean; updated_at: string }

declare global {
  interface Window {
    webkit?: { messageHandlers?: { notifications?: { postMessage: (msg: unknown) => void } } };
  }
}

function syncNativeReminders(enabled: boolean, minutesBefore: number, meetings: any[]) {
  const upcoming = meetings
    .filter((m) => m.status === "scheduled" || m.status === "rescheduled")
    .map((m) => ({ id: m.id, title: m.title, start_time: m.start_time }));
  try {
    window.webkit?.messageHandlers?.notifications?.postMessage({ action: "sync", enabled, minutesBefore, meetings: upcoming });
  } catch { /* not in WKWebView */ }
}

function sendTestNativeNotification() {
  try {
    window.webkit?.messageHandlers?.notifications?.postMessage({ action: "test" });
  } catch { /* not in WKWebView */ }
}

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayKey = (iso: string) => ymd(new Date(iso));
const fmtTime = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`;
const HOURS = Array.from({ length: 15 }, (_, i) => i + 7); // 7 AM – 9 PM

function Dock({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <aside className="dock">
      <div className="dock-head">
        <div style={{ minWidth: 0 }}>
          <div className="dock-title">{title}</div>
          {sub && <div className="dock-sub">{sub}</div>}
        </div>
        <button className="btn btn-ghost icon-btn" onClick={onClose}><X size={16} /></button>
      </div>
      <div className="dock-body">{children}</div>
    </aside>
  );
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
  const [locale, setLocale] = useState<Locale>(() => (localStorage.getItem("atelier_lang") as Locale) === "en" ? "en" : "es");
  const [toastMsg, setToastMsg] = useState("");

  const [remindersEnabled, setRemindersEnabled] = useState<boolean>(() => localStorage.getItem("atelier_reminders_on") !== "false");
  const [reminderMinutes, setReminderMinutes] = useState<number>(() => Number(localStorage.getItem("atelier_reminders_min") || "15"));

  const [agencyName, setAgencyName] = useState("Folio");
  const [leads, setLeads] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  const [clients, setClients] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [notes, setNotes] = useState<NoteRow[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [leadNotes, setLeadNotes] = useState<any[]>([]);
  const [paymentLinks, setPaymentLinks] = useState<any[]>([]);
  const [stripeRev, setStripeRev] = useState<any>({
    connected: false, currency: "USD", usdToMxnRate: 20,
    converted: { USD: { grossRevenue: 0, availableBalance: 0, pendingBalance: 0 }, MXN: { grossRevenue: 0, availableBalance: 0, pendingBalance: 0 } },
    recentCharges: [],
  });
  const [revCurrency, setRevCurrency] = useState<"MXN" | "USD">(() => (localStorage.getItem("atelier_rev_curr") === "USD" ? "USD" : "MXN"));

  // Calendar
  const todayStr = ymd(new Date());
  const [calMonth, setCalMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [mForm, setMForm] = useState({ title: "", client_name: "", time: "10:00", duration: 30 });

  // Notes
  const [noteSearch, setNoteSearch] = useState("");
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [noteTitleDraft, setNoteTitleDraft] = useState("");
  const [noteBodyDraft, setNoteBodyDraft] = useState("");
  const [noteSaveState, setNoteSaveState] = useState<"" | "saving" | "saved">("");
  const [mobileEditingNote, setMobileEditingNote] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Leads
  const [leadView, setLeadView] = useState<"list" | "board">("list");
  const [leadSearch, setLeadSearch] = useState("");
  const [leadStageFilter, setLeadStageFilter] = useState<string>("ALL");
  const [composeLead, setComposeLead] = useState(false);
  const [leadForm, setLeadForm] = useState({ full_name: "", email: "", phone: "", company: "", estimated_budget: "" });
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [leadNoteDraft, setLeadNoteDraft] = useState("");

  // Clients / Payments / Tasks / Settings
  const [composeClient, setComposeClient] = useState(false);
  const [clientForm, setClientForm] = useState({ full_name: "", email: "", company: "", contract_value: "", payment_status: "Pending" });
  const [composePay, setComposePay] = useState(false);
  const [payForm, setPayForm] = useState({ title: "", description: "", amount: "", currency: "MXN", billingType: "subscription" as "subscription" | "one_time", billingInterval: "month" as "month" | "year" | "week" });
  const [payLoading, setPayLoading] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [stripeKeyInput, setStripeKeyInput] = useState("");
  const [agencyNameDraft, setAgencyNameDraft] = useState("");

  // AI Assistant state
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // Invoices state
  const [composeInvoice, setComposeInvoice] = useState(false);
  const [invClient, setInvClient] = useState("");
  const [invEmail, setInvEmail] = useState("");
  const [invTaxId, setInvTaxId] = useState("");
  const [invDue, setInvDue] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [invCurrency, setInvCurrency] = useState<"MXN" | "USD" | "EUR">("MXN");
  const [invTax, setInvTax] = useState(true);
  const [invNotes, setInvNotes] = useState("");
  const [invItems, setInvItems] = useState<Array<{ id: string; desc: string; qty: number; price: number }>>([
    { id: "1", desc: "", qty: 1, price: 0 },
  ]);

  // Sidebar Work Timer state
  const [timerSec, setTimerSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    if (!timerRunning) return;
    const iv = setInterval(() => setTimerSec((s) => s + 1), 1000);
    return () => clearInterval(iv);
  }, [timerRunning]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages, chatLoading]);

  const t = DICT[locale];
  const notify = useCallback((msg: string) => { setToastMsg(msg); setTimeout(() => setToastMsg(""), 2600); }, []);

  useEffect(() => {
    const saved = localStorage.getItem("atelier_user_v2");
    if (saved) { try { setUser(JSON.parse(saved)); } catch { localStorage.removeItem("atelier_user_v2"); } }
    supabase.from("users").select("id").limit(1).then(({ data }) => {
      if (!data || data.length === 0) setAuthMode("register");
      setAuthReady(true);
    });
  }, []);

  const loadAll = useCallback(async () => {
    const [sRes, lRes, mRes, cRes, tRes, nRes, invRes, plRes, lnRes, stRev] = await Promise.all([
      supabase.from("agency_settings").select("*").limit(1).maybeSingle(),
      supabase.from("leads").select("*").order("created_at", { ascending: false }),
      supabase.from("meetings").select("*").order("start_time", { ascending: true }),
      supabase.from("clients").select("*").order("created_at", { ascending: false }),
      supabase.from("tasks").select("*").order("created_at", { ascending: false }),
      supabase.from("agency_notes").select("*").order("is_pinned", { ascending: false }).order("updated_at", { ascending: false }),
      supabase.from("invoices").select("*").order("created_at", { ascending: false }),
      supabase.from("payment_links").select("*").order("created_at", { ascending: false }),
      supabase.from("notes").select("*").not("lead_id", "is", null).order("created_at", { ascending: false }),
      fetchStripeRevenue(),
    ]);
    if (sRes.data?.agency_name) { setAgencyName(sRes.data.agency_name); setAgencyNameDraft(sRes.data.agency_name); }
    const mtgs = mRes.data || [];
    setLeads(lRes.data || []); setMeetings(mtgs); setClients(cRes.data || []); setTasks(tRes.data || []);
    setNotes((nRes.data as NoteRow[]) || []); setInvoices(invRes.data || []); setPaymentLinks(plRes.data || []); setLeadNotes(lnRes.data || []);
    setStripeRev(stRev);
    syncNativeReminders(remindersEnabled, reminderMinutes, mtgs);
  }, [remindersEnabled, reminderMinutes]);

  useEffect(() => { if (user) loadAll(); }, [user, loadAll]);

  function toggleReminders(nextEnabled: boolean, nextMin = reminderMinutes) {
    setRemindersEnabled(nextEnabled); setReminderMinutes(nextMin);
    localStorage.setItem("atelier_reminders_on", String(nextEnabled));
    localStorage.setItem("atelier_reminders_min", String(nextMin));
    syncNativeReminders(nextEnabled, nextMin, meetings);
    notify(nextEnabled ? `Recordatorios activados · ${nextMin} min antes` : "Recordatorios desactivados");
  }

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault(); setAuthErr(""); setAuthLoading(true);
    try {
      const cleanEmail = authEmail.trim().toLowerCase();
      const passHash = await sha256(authPass);
      if (authMode === "register") {
        const { data: exists } = await supabase.from("users").select("id").eq("email", cleanEmail).maybeSingle();
        if (exists) { setAuthErr("Ya existe una cuenta con ese correo."); return; }
        const { data: created, error } = await supabase.from("users")
          .insert({ email: cleanEmail, password_hash: passHash, name: authName.trim() || "Owner", role: "Owner" })
          .select("id, name, email, role").single();
        if (error || !created) { setAuthErr(error?.message || "No se pudo crear la cuenta."); return; }
        localStorage.setItem("atelier_user_v2", JSON.stringify(created)); setUser(created);
      } else {
        const { data: found } = await supabase.from("users").select("id, name, email, role, password_hash").eq("email", cleanEmail).maybeSingle();
        if (!found || found.password_hash !== passHash) { setAuthErr("Correo o contraseña incorrectos."); return; }
        const profile = { id: found.id, name: found.name, email: found.email, role: found.role };
        localStorage.setItem("atelier_user_v2", JSON.stringify(profile)); setUser(profile);
      }
    } finally { setAuthLoading(false); }
  }

  function logout() { localStorage.removeItem("atelier_user_v2"); setUser(null); setAuthPass(""); }

  // ── Leads
  async function createLead(e: React.FormEvent) {
    e.preventDefault();
    const em = leadForm.email.trim().toLowerCase();
    const name = leadForm.full_name.trim() || leadForm.company.trim() || em || "Sin nombre";
    const { error } = await supabase.from("leads").insert({
      full_name: name, email: em, phone: leadForm.phone.trim() || null, company: leadForm.company.trim() || null,
      estimated_budget: leadForm.estimated_budget ? Number(leadForm.estimated_budget) : null, stage: "New Lead",
    });
    if (error) return notify(error.message);
    setComposeLead(false); setLeadForm({ full_name: "", email: "", phone: "", company: "", estimated_budget: "" });
    notify("Prospecto guardado"); loadAll();
  }
  async function updateLeadStage(id: string, stage: string) {
    await supabase.from("leads").update({ stage, updated_at: new Date().toISOString() }).eq("id", id); loadAll();
  }
  async function deleteLead(id: string) {
    await supabase.from("leads").delete().eq("id", id);
    if (selectedLeadId === id) setSelectedLeadId(null);
    notify("Prospecto eliminado"); loadAll();
  }
  async function convertLead(l: any) {
    await supabase.from("clients").insert({
      lead_id: l.id, full_name: l.full_name, email: l.email || "", phone: l.phone, company: l.company,
      contract_value: l.estimated_budget || 0, payment_status: "Pending",
    });
    await supabase.from("leads").update({ stage: "Won" }).eq("id", l.id);
    notify("Convertido a cliente"); loadAll();
  }
  async function addLeadNote(leadId: string) {
    if (!leadNoteDraft.trim()) return;
    await supabase.from("notes").insert({ lead_id: leadId, content: leadNoteDraft.trim() });
    setLeadNoteDraft(""); loadAll();
  }

  // ── Meetings
  async function createMeeting(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDay) return;
    const start = new Date(`${selectedDay}T${mForm.time}:00`);
    const end = new Date(start.getTime() + mForm.duration * 60000);
    const who = mForm.client_name.trim();
    await supabase.from("meetings").insert({
      title: mForm.title.trim() || (who ? `Reunión con ${who}` : "Reunión"),
      client_name: who || "—", client_email: "",
      start_time: start.toISOString(), end_time: end.toISOString(),
      status: "scheduled", location_type: "google_meet",
      manage_token: crypto.randomUUID().replace(/-/g, ""),
    });
    setMForm({ title: "", client_name: "", time: mForm.time, duration: mForm.duration });
    notify("Reunión agendada"); loadAll();
  }
  async function updateMeetingStatus(id: string, status: string) { await supabase.from("meetings").update({ status }).eq("id", id); loadAll(); }
  async function deleteMeeting(id: string) { await supabase.from("meetings").delete().eq("id", id); notify("Reunión eliminada"); loadAll(); }

  // ── Notes
  function selectNote(n: NoteRow) {
    setActiveNoteId(n.id); setNoteTitleDraft(n.title); setNoteBodyDraft(n.content);
    setNoteSaveState(""); setMobileEditingNote(true);
  }
  async function createNewNote() {
    const { data, error } = await supabase.from("agency_notes").insert({ title: "", content: "", is_pinned: false }).select("*").single();
    if (error || !data) return notify("No se pudo crear la nota");
    setNotes((p) => [data as NoteRow, ...p]); selectNote(data as NoteRow);
  }
  function scheduleNoteAutoSave(id: string, title: string, content: string) {
    setNoteSaveState("saving");
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      const now = new Date().toISOString();
      await supabase.from("agency_notes").update({ title, content, updated_at: now }).eq("id", id);
      setNotes((p) => p.map((n) => (n.id === id ? { ...n, title, content, updated_at: now } : n)));
      setNoteSaveState("saved");
    }, 450);
  }
  async function togglePinNote(n: NoteRow) {
    await supabase.from("agency_notes").update({ is_pinned: !n.is_pinned, updated_at: new Date().toISOString() }).eq("id", n.id); loadAll();
  }
  async function deleteNote(id: string) {
    await supabase.from("agency_notes").delete().eq("id", id);
    if (activeNoteId === id) { setActiveNoteId(null); setNoteTitleDraft(""); setNoteBodyDraft(""); setMobileEditingNote(false); }
    loadAll();
  }

  // ── Clients / Tasks / Payments / Settings
  async function createClient(e: React.FormEvent) {
    e.preventDefault();
    await supabase.from("clients").insert({
      full_name: clientForm.full_name.trim() || clientForm.company.trim() || "Cliente", email: clientForm.email.trim(),
      company: clientForm.company.trim() || null, contract_value: Number(clientForm.contract_value) || 0, payment_status: clientForm.payment_status,
    });
    setComposeClient(false); setClientForm({ full_name: "", email: "", company: "", contract_value: "", payment_status: "Pending" });
    notify("Cliente agregado"); loadAll();
  }
  async function deleteClient(id: string) { await supabase.from("clients").delete().eq("id", id); notify("Cliente eliminado"); loadAll(); }
  async function addTask(e: React.FormEvent) {
    e.preventDefault(); if (!taskTitle.trim()) return;
    await supabase.from("tasks").insert({ title: taskTitle.trim(), status: "Todo", priority: "Medium" }); setTaskTitle(""); loadAll();
  }
  async function toggleTask(tk: any) { await supabase.from("tasks").update({ status: tk.status === "Done" ? "Todo" : "Done" }).eq("id", tk.id); loadAll(); }
  async function deleteTask(id: string) { await supabase.from("tasks").delete().eq("id", id); loadAll(); }

  async function createPaymentPage(e: React.FormEvent) {
    e.preventDefault(); setPayLoading(true);
    try {
      await createStripePaymentLinkDirect({
        title: payForm.title, description: payForm.description, amount: Number(payForm.amount), currency: payForm.currency,
        billingType: payForm.billingType, billingInterval: payForm.billingType === "subscription" ? payForm.billingInterval : null,
      });
      setComposePay(false);
      setPayForm({ title: "", description: "", amount: "", currency: "MXN", billingType: "subscription", billingInterval: "month" });
      notify("Link de Stripe creado"); loadAll();
    } catch (err: any) { notify(err.message || "Error creando link"); } finally { setPayLoading(false); }
  }
  async function saveAgencySettings(e: React.FormEvent) {
    e.preventDefault();
    const { data: row } = await supabase.from("agency_settings").select("id").limit(1).maybeSingle();
    if (row) { await supabase.from("agency_settings").update({ agency_name: agencyNameDraft }).eq("id", row.id); setAgencyName(agencyNameDraft); notify("Ajustes guardados"); }
  }
  async function handleConnectStripe(e: React.FormEvent) {
    e.preventDefault();
    try { const r = await connectStripeKey(stripeKeyInput); setStripeKeyInput(""); notify(`Stripe conectado · ${r.accountName}`); loadAll(); }
    catch (err: any) { notify(err.message || "Llave inválida"); }
  }

  async function handleSendChat(overrideText?: string) {
    const text = (overrideText ?? chatInput).trim();
    if (!text || chatLoading) return;
    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: text,
      timestamp: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatInput("");
    setChatLoading(true);
    try {
      const res = await sendAssistantMessage([...chatMessages, userMsg], text, {
        agencyName,
        leads,
        meetings,
        clients,
        tasks,
        notes,
        stripeRevenueMxn: stripeRev.converted?.MXN?.grossRevenue || 0,
        stripeRevenueUsd: stripeRev.converted?.USD?.grossRevenue || 0,
      });
      setChatMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: res.reply,
          actions: res.actionsExecuted,
          timestamp: new Date().toISOString(),
        },
      ]);
      if (res.actionsExecuted.length > 0) {
        loadAll();
      }
    } catch (err: any) {
      setChatMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          content: `Error al conectar con NVIDIA AI: ${err.message || "intenta de nuevo"}`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  }

  async function createInvoice(e: React.FormEvent) {
    e.preventDefault();
    const cleanItems = invItems.filter((it) => it.desc.trim() || it.price > 0);
    if (cleanItems.length === 0) { notify("Agrega al menos un concepto"); return; }
    const subtotal = cleanItems.reduce((s, it) => s + (Number(it.qty) || 1) * (Number(it.price) || 0), 0);
    const taxRate = invTax ? 16 : 0;
    const taxAmount = Math.round(subtotal * (taxRate / 100) * 100) / 100;
    const total = Math.round((subtotal + taxAmount) * 100) / 100;
    const num = `FOL-${String(invoices.length + 1).padStart(4, "0")}`;
    const { error } = await supabase.from("invoices").insert({
      invoice_number: num,
      client_name: invClient.trim() || "Cliente",
      client_email: invEmail.trim() || null,
      client_tax_id: invTaxId.trim() || null,
      currency: invCurrency,
      items: cleanItems.map((it) => ({ desc: it.desc.trim() || "Servicio", qty: Number(it.qty) || 1, price: Number(it.price) || 0 })),
      subtotal,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total,
      status: "Borrador",
      due_date: invDue || null,
      notes: invNotes.trim() || null,
    });
    if (error) { notify(error.message); return; }
    setComposeInvoice(false);
    setInvClient(""); setInvEmail(""); setInvTaxId(""); setInvNotes("");
    setInvItems([{ id: crypto.randomUUID(), desc: "", qty: 1, price: 0 }]);
    notify(`Factura ${num} creada`);
    loadAll();
  }

  async function updateInvoiceStatus(id: string, status: string) {
    await supabase.from("invoices").update({ status }).eq("id", id);
    setInvoices((prev) => prev.map((inv) => (inv.id === id ? { ...inv, status } : inv)));
  }

  async function deleteInvoice(id: string) {
    await supabase.from("invoices").delete().eq("id", id);
    notify("Factura eliminada");
    loadAll();
  }

  function printInvoice(inv: any) {
    const items: Array<{ desc: string; qty: number; price: number }> = Array.isArray(inv.items) ? inv.items : [];
    const html = `<!doctype html><html><head><meta charset="utf-8"/><title>${inv.invoice_number}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif; color: #111; max-width: 720px; margin: 40px auto; padding: 0 24px; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 1px solid #e5e5e7; padding-bottom: 20px; margin-bottom: 24px; }
  h1 { margin: 0; font-size: 24px; letter-spacing: -0.02em; }
  .muted { color: #666; font-size: 13px; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; margin: 24px 0; }
  th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: #666; border-bottom: 1px solid #e5e5e7; padding: 8px 0; }
  td { padding: 10px 0; border-bottom: 1px solid #f0f0f2; font-size: 14px; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .totals { margin-left: auto; width: 260px; font-size: 14px; }
  .totals div { display: flex; justify-content: space-between; padding: 5px 0; }
  .totals .grand { font-size: 18px; font-weight: 700; border-top: 1px solid #111; padding-top: 10px; margin-top: 6px; }
  @media print { .no-print { display: none; } }
</style></head><body>
  <div class="top">
    <div><h1>${agencyName}</h1><div class="muted">Factura ${inv.invoice_number}</div></div>
    <div style="text-align:right">
      <div style="font-weight:600">${inv.client_name}</div>
      ${inv.client_email ? `<div class="muted">${inv.client_email}</div>` : ""}
      ${inv.client_tax_id ? `<div class="muted">RFC / Tax ID: ${inv.client_tax_id}</div>` : ""}
      <div class="muted">Fecha: ${new Date(inv.created_at).toLocaleDateString()}</div>
      ${inv.due_date ? `<div class="muted">Vence: ${inv.due_date}</div>` : ""}
    </div>
  </div>
  <table>
    <thead><tr><th>Concepto</th><th class="num">Cant.</th><th class="num">Precio</th><th class="num">Importe</th></tr></thead>
    <tbody>
      ${items.map((it) => `<tr><td>${it.desc}</td><td class="num">${it.qty}</td><td class="num">$${Number(it.price).toLocaleString()}</td><td class="num">$${(Number(it.qty) * Number(it.price)).toLocaleString()}</td></tr>`).join("")}
    </tbody>
  </table>
  <div class="totals">
    <div><span>Subtotal</span><span>$${Number(inv.subtotal).toLocaleString()} ${inv.currency}</span></div>
    ${Number(inv.tax_rate) > 0 ? `<div><span>IVA (${inv.tax_rate}%)</span><span>$${Number(inv.tax_amount).toLocaleString()} ${inv.currency}</span></div>` : ""}
    <div class="grand"><span>Total</span><span>$${Number(inv.total).toLocaleString()} ${inv.currency}</span></div>
  </div>
  ${inv.notes ? `<p class="muted" style="margin-top:32px">${inv.notes}</p>` : ""}
  <div class="no-print" style="margin-top:32px"><button onclick="window.print()" style="padding:8px 16px;font-size:14px;cursor:pointer">Imprimir / Guardar PDF</button></div>
</body></html>`;
    const w = window.open("", "_blank");
    if (w) { w.document.write(html); w.document.close(); setTimeout(() => w.print(), 250); }
    else { notify("No se pudo abrir vista de impresión"); }
  }

  function invoiceToStripeLink(inv: any) {
    setPayForm({
      title: `Factura ${inv.invoice_number} — ${inv.client_name}`,
      description: (Array.isArray(inv.items) ? inv.items.map((i: any) => i.desc).join(", ") : "").slice(0, 140),
      amount: String(inv.total),
      currency: inv.currency || "MXN",
      billingType: "one_time",
      billingInterval: "month",
    });
    setComposePay(true);
    setTab("payments");
    notify("Factura cargada en Pagos");
  }

  // ── Auth screen
  if (!authReady) return <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#8e8e96" }}>Cargando…</div>;

  if (!user) {
    return (
      <div style={{ minHeight: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
        <div style={{ width: "100%", maxWidth: 340 }}>
          <div style={{ textAlign: "center", marginBottom: 26 }}>
            <img src="./logo.png" className="brand-img" style={{ width: 52, height: 52, borderRadius: 14, margin: "0 auto 14px", display: "block" }} alt="Folio" />
            <h1 style={{ fontSize: 21, fontWeight: 650, letterSpacing: "-0.02em" }}>{authMode === "register" ? t.createAcc : t.signIn}</h1>
            <p style={{ color: "#8e8e96", marginTop: 5 }}>Tu información sincronizada en todos tus dispositivos.</p>
          </div>
          <form onSubmit={handleAuthSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {authErr && <div style={{ color: "#ff5a52", fontSize: 12 }}>{authErr}</div>}
            {authMode === "register" && <input className="input" required placeholder="Nombre" value={authName} onChange={(e) => setAuthName(e.target.value)} />}
            <input className="input" type="email" required placeholder="Correo" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} />
            <input className="input" type="password" required minLength={6} placeholder="Contraseña" value={authPass} onChange={(e) => setAuthPass(e.target.value)} />
            <button type="submit" disabled={authLoading} className="btn btn-primary" style={{ height: 38 }}>{authLoading ? "…" : authMode === "register" ? t.createAcc : t.signIn}</button>
            <button type="button" className="btn btn-ghost" onClick={() => { setAuthMode(authMode === "login" ? "register" : "login"); setAuthErr(""); }}>
              {authMode === "login" ? "Crear cuenta nueva" : "Ya tengo cuenta"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ── Derived
  const sel = stripeRev.converted?.[revCurrency] || { grossRevenue: 0, availableBalance: 0, pendingBalance: 0 };
  const totalRevenue = stripeRev.connected ? sel.grossRevenue : clients.reduce((s, c) => s + (Number(c.contract_value) || 0), 0);
  const wonCount = leads.filter((l) => l.stage === "Won").length;
  const convRate = leads.length ? Math.round((wonCount / leads.length) * 100) : 0;
  const upcomingCount = meetings.filter((m) => (m.status === "scheduled" || m.status === "rescheduled") && new Date(m.start_time) >= new Date()).length;

  // Calendar grid (6 weeks, with adjacent-month days)
  const cy = calMonth.getFullYear(), cm = calMonth.getMonth();
  const gridStart = new Date(cy, cm, 1 - new Date(cy, cm, 1).getDay());
  const cells = Array.from({ length: 42 }, (_, i) => new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i));
  const meetingsByDay: Record<string, any[]> = {};
  meetings.forEach((m) => { (meetingsByDay[dayKey(m.start_time)] ||= []).push(m); });
  const dayMeetings = selectedDay ? meetingsByDay[selectedDay] || [] : [];
  const dayHeader = selectedDay ? new Date(`${selectedDay}T12:00:00`).toLocaleDateString(locale === "es" ? "es-MX" : "en-US", { weekday: "long", day: "numeric", month: "long" }) : "";

  // Leads filtering
  const q = leadSearch.trim().toLowerCase();
  const filteredLeads = leads.filter((l) =>
    (leadStageFilter === "ALL" || l.stage === leadStageFilter) &&
    (!q || `${l.full_name} ${l.email} ${l.company}`.toLowerCase().includes(q))
  );
  const selectedLead = leads.find((l) => l.id === selectedLeadId) || null;

  // Notes filtering + grouping
  const nq = noteSearch.trim().toLowerCase();
  const filteredNotes = notes.filter((n) => !nq || `${n.title} ${n.content}`.toLowerCase().includes(nq));
  const pinned = filteredNotes.filter((n) => n.is_pinned);
  const others = filteredNotes.filter((n) => !n.is_pinned);
  const activeNote = notes.find((n) => n.id === activeNoteId) || null;

  const navItems: Array<{ id: TabId; label: string; icon: any }> = [
    { id: "overview", label: t.overview, icon: LayoutGrid },
    { id: "assistant", label: t.assistant, icon: MessageSquare },
    { id: "leads", label: t.leads, icon: Users },
    { id: "meetings", label: t.meetings, icon: Calendar },
    { id: "notes", label: t.notes, icon: FileText },
    { id: "clients", label: t.clients, icon: Briefcase },
    { id: "payments", label: t.payments, icon: CreditCard },
    { id: "invoices", label: t.invoices, icon: Receipt },
    { id: "tasks", label: t.tasks, icon: CheckSquare },
    { id: "settings", label: t.settings, icon: Settings },
  ];
  const mobileTabs: TabId[] = ["overview", "assistant", "leads", "meetings", "invoices", "payments"];
  const timerFormatted = `${pad(Math.floor(timerSec / 3600))}:${pad(Math.floor((timerSec % 3600) / 60))}:${pad(timerSec % 60)}`;

  const noteRow = (n: NoteRow) => (
    <button key={n.id} onClick={() => selectNote(n)} className={`note-row ${activeNoteId === n.id ? "active" : ""}`}>
      <div className="note-name">{n.title || "Nueva nota"}</div>
      <div className="note-meta">
        {new Date(n.updated_at).toLocaleDateString(locale === "es" ? "es-MX" : "en-US", { day: "numeric", month: "short" })}  {n.content || "Sin texto adicional"}
      </div>
    </button>
  );

  const leadDockOpen = tab === "leads" && selectedLead;
  const dayDockOpen = tab === "meetings" && selectedDay;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <img src="./logo.png" className="brand-img" alt="Folio" />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{agencyName}</span>
        </div>
        <nav className="nav-list">
          {navItems.map((item, i) => {
            const Icon = item.icon;
            return (
              <React.Fragment key={item.id}>
                {i === 8 && <div className="nav-sep" />}
                <button onClick={() => setTab(item.id)} className={`nav-item ${tab === item.id ? "active" : ""}`}>
                  <Icon size={15} /><span>{item.label}</span>
                </button>
              </React.Fragment>
            );
          })}
        </nav>

        {/* Work Timer */}
        <div className="timer-box">
          <div style={{ fontVariantNumeric: "tabular-nums", fontSize: 12, fontWeight: 600, color: timerRunning ? "#0a84ff" : "#c7c7cc" }}>
            {timerFormatted}
          </div>
          <div style={{ display: "flex", gap: 3 }}>
            <button className="btn btn-ghost icon-btn" style={{ width: 24, height: 24 }} onClick={() => setTimerRunning((r) => !r)} title={timerRunning ? "Pausar" : "Iniciar"}>
              {timerRunning ? <Pause size={12} /> : <Play size={12} />}
            </button>
            {timerSec > 0 && (
              <button className="btn btn-ghost icon-btn" style={{ width: 24, height: 24 }} onClick={() => { setTimerRunning(false); setTimerSec(0); }} title="Reiniciar">
                <RotateCcw size={11} />
              </button>
            )}
          </div>
        </div>
        <div className="sidebar-footer">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 12, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis" }}>{user.name}</div>
            <div style={{ fontSize: 11, color: "#8e8e96" }}>{user.role}</div>
          </div>
          <div style={{ display: "flex", gap: 4 }}>
            <button className="btn btn-sm btn-ghost" onClick={() => { const n = locale === "es" ? "en" : "es"; setLocale(n); localStorage.setItem("atelier_lang", n); }}>{locale.toUpperCase()}</button>
            <button className="btn btn-sm btn-ghost" onClick={logout} title={t.signOut}><LogOut size={13} /></button>
          </div>
        </div>
      </aside>

      <div className="main-wrap">
        <header className="mobile-header">
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
            <img src="./logo.png" className="brand-img" alt="Folio" /><span>{agencyName}</span>
          </div>
          <div style={{ display: "flex", gap: 4 }}>
            <button className="btn btn-sm btn-ghost" onClick={() => setTab("notes")} title={t.notes}><FileText size={15} /></button>
            <button className="btn btn-sm btn-ghost" onClick={() => setTab("tasks")} title={t.tasks}><CheckSquare size={15} /></button>
            <button className="btn btn-sm btn-ghost" onClick={() => setTab("settings")} title={t.settings}><Settings size={15} /></button>
          </div>
        </header>

        <div className="content-row">
          <div className={`main-scroll ${tab === "notes" || tab === "assistant" ? "flush" : ""}`}>
            {/* ───── AI ASSISTANT (Minimal, zero AI slop) ───── */}
            {tab === "assistant" ? (
              <div className="chat-shell">
                <div className="chat-head">
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{t.assistant}</div>
                  {chatMessages.length > 0 && (
                    <button className="btn btn-sm btn-ghost" onClick={() => setChatMessages([])}>Limpiar</button>
                  )}
                </div>

                <div className="chat-messages">
                  {chatMessages.length === 0 ? (
                    <div style={{ marginTop: "auto", marginBottom: "auto", color: "#8e8e96", fontSize: 13 }}>
                      Escribe lo que necesitas hacer en {agencyName}: crear una nota, agendar una reunión, agregar un prospecto o una tarea.
                    </div>
                  ) : (
                    chatMessages.map((msg) => (
                      <div key={msg.id} className={`chat-msg ${msg.role}`}>
                        <div className="chat-role">{msg.role === "user" ? user.name.split(" ")[0] : agencyName}</div>
                        <div className="chat-text">{msg.content}</div>
                        {msg.actions && msg.actions.length > 0 && (
                          <div className="chat-actions-list">
                            {msg.actions.map((a, idx) => (
                              <div key={idx} className="chat-action-line">✓ {a}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                  {chatLoading && (
                    <div className="chat-msg assistant">
                      <div className="chat-role">{agencyName}</div>
                      <div className="chat-text" style={{ color: "#8e8e96" }}>Escribiendo…</div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                <form className="chat-input-bar" onSubmit={(e) => { e.preventDefault(); handleSendChat(); }}>
                  <div className="chat-input-inner">
                    <input
                      className="input"
                      placeholder="Escribe una instrucción…"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                    />
                    <button type="submit" disabled={chatLoading || !chatInput.trim()} className="btn btn-primary">
                      <Send size={14} />
                    </button>
                  </div>
                </form>
              </div>
            ) : tab === "notes" ? (
              <div className={`notes-shell ${mobileEditingNote ? "editing" : ""}`}>
                <div className="notes-list-pane">
                  <div className="notes-list-head">
                    <div style={{ position: "relative", flex: 1 }}>
                      <Search size={13} style={{ position: "absolute", left: 10, top: 10, color: "#8e8e96" }} />
                      <input className="input" style={{ paddingLeft: 30 }} placeholder="Buscar" value={noteSearch} onChange={(e) => setNoteSearch(e.target.value)} />
                    </div>
                    <button className="btn btn-primary icon-btn" style={{ height: 34, width: 34 }} onClick={createNewNote} title={t.newNote}><Plus size={15} /></button>
                  </div>
                  <div className="notes-list-scroll">
                    {filteredNotes.length === 0 && <div className="empty">{t.emptyNotes}</div>}
                    {pinned.length > 0 && <div className="note-group">Fijadas</div>}
                    {pinned.map(noteRow)}
                    {others.length > 0 && pinned.length > 0 && <div className="note-group">Notas</div>}
                    {others.map(noteRow)}
                  </div>
                </div>
                <div className="notes-editor-pane">
                  {activeNote ? (
                    <>
                      <div className="note-toolbar">
                        <button className="btn btn-ghost btn-sm" onClick={() => setMobileEditingNote(false)} style={{ visibility: "visible" }}><ArrowLeft size={14} /> {t.notes}</button>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span style={{ fontSize: 11, color: "#5f5f67" }}>{noteSaveState === "saving" ? "Guardando…" : noteSaveState === "saved" ? "Guardado" : ""}</span>
                          <button className="btn btn-ghost icon-btn" onClick={() => togglePinNote(activeNote)}><Pin size={14} color={activeNote.is_pinned ? "#ffd60a" : "#8e8e96"} /></button>
                          <button className="btn btn-ghost icon-btn" onClick={() => deleteNote(activeNote.id)}><Trash2 size={14} color="#ff5a52" /></button>
                        </div>
                      </div>
                      <div className="note-date">{new Date(activeNote.updated_at).toLocaleString(locale === "es" ? "es-MX" : "en-US", { dateStyle: "long", timeStyle: "short" })}</div>
                      <input className="note-title-input" placeholder="Título" value={noteTitleDraft}
                        onChange={(e) => { setNoteTitleDraft(e.target.value); scheduleNoteAutoSave(activeNote.id, e.target.value, noteBodyDraft); }} />
                      <textarea className="note-body-input" placeholder="Empieza a escribir…" value={noteBodyDraft}
                        onChange={(e) => { setNoteBodyDraft(e.target.value); scheduleNoteAutoSave(activeNote.id, noteTitleDraft, e.target.value); }} />
                    </>
                  ) : (
                    <div className="notes-empty">
                      <FileText size={30} opacity={0.5} />
                      <span>Selecciona o crea una nota</span>
                      <button className="btn btn-primary" onClick={createNewNote}><Plus size={14} /> {t.newNote}</button>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="container">
                {/* ───── OVERVIEW ───── */}
                {tab === "overview" && (
                  <>
                    <div className="page-header">
                      <div><h1 className="page-title">{t.overview}</h1><p className="page-sub">Hola, {user.name.split(" ")[0]}</p></div>
                      <div style={{ display: "flex", gap: 8 }}>
                        <button className="btn" onClick={() => { setTab("meetings"); setSelectedDay(todayStr); }}><Calendar size={14} /> {t.newMeeting}</button>
                        <button className="btn btn-primary" onClick={() => { setTab("leads"); setComposeLead(true); }}><Plus size={14} /> {t.newLead}</button>
                      </div>
                    </div>

                    <div className="card"><div className="metrics-grid">
                      <div className="metric-cell"><div className="metric-label">{t.leads}</div><div className="metric-val">{leads.length}</div></div>
                      <div className="metric-cell"><div className="metric-label">Próximas reuniones</div><div className="metric-val">{upcomingCount}</div></div>
                      <div className="metric-cell"><div className="metric-label">Conversión</div><div className="metric-val">{convRate}%</div></div>
                      <div className="metric-cell"><div className="metric-label">{t.clients}</div><div className="metric-val">{clients.length}</div></div>
                      <div className="metric-cell">
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                          <span className="metric-label">{stripeRev.connected ? "Stripe" : "Ingresos"}</span>
                          {stripeRev.connected && (
                            <div className="segmented">
                              {(["MXN", "USD"] as const).map((c) => (
                                <button key={c} style={{ padding: "2px 7px", fontSize: 10 }} className={revCurrency === c ? "active" : ""}
                                  onClick={() => { setRevCurrency(c); localStorage.setItem("atelier_rev_curr", c); }}>{c}</button>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="metric-val">${totalRevenue.toLocaleString()} <span style={{ fontSize: 12, color: "#8e8e96", fontWeight: 500 }}>{stripeRev.connected ? revCurrency : ""}</span></div>
                      </div>
                    </div></div>

                    <div className="two-col">
                      <div>
                        <div className="section-title">Próximas reuniones</div>
                        <div className="card">
                          {meetings.filter((m) => new Date(m.start_time) >= new Date() && m.status !== "canceled").slice(0, 5).map((m) => (
                            <div key={m.id} className="row-item row-click" onClick={() => { setTab("meetings"); setSelectedDay(dayKey(m.start_time)); }}>
                              <div><div style={{ fontWeight: 500 }}>{m.title}</div><div style={{ fontSize: 11, color: "#8e8e96" }}>{new Date(m.start_time).toLocaleDateString()} · {fmtTime(m.start_time)}</div></div>
                              <span className="badge">{m.status}</span>
                            </div>
                          ))}
                          {upcomingCount === 0 && <div className="empty">Nada agendado.</div>}
                        </div>
                      </div>
                      <div>
                        <div className="section-title">Prospectos recientes</div>
                        <div className="card">
                          {leads.slice(0, 5).map((l) => (
                            <div key={l.id} className="row-item row-click" onClick={() => { setTab("leads"); setSelectedLeadId(l.id); }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <div className="avatar">{(l.full_name || "?").charAt(0).toUpperCase()}</div>
                                <div><div style={{ fontWeight: 500 }}>{l.full_name}</div><div style={{ fontSize: 11, color: "#8e8e96" }}>{l.company || l.email || "—"}</div></div>
                              </div>
                              <span className="badge">{l.stage}</span>
                            </div>
                          ))}
                          {leads.length === 0 && <div className="empty">{t.emptyLeads}</div>}
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {/* ───── LEADS ───── */}
                {tab === "leads" && (
                  <>
                    <div className="page-header">
                      <div><h1 className="page-title">{t.leads}</h1><p className="page-sub">{leads.length} en total · {wonCount} ganados</p></div>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <div className="segmented">
                          <button className={leadView === "list" ? "active" : ""} onClick={() => setLeadView("list")}>Lista</button>
                          <button className={leadView === "board" ? "active" : ""} onClick={() => setLeadView("board")}>Tablero</button>
                        </div>
                        <button className="btn btn-primary" onClick={() => setComposeLead(!composeLead)}><Plus size={14} /> {t.newLead}</button>
                      </div>
                    </div>

                    {composeLead && (
                      <form className="composer" onSubmit={createLead}>
                        <div className="composer-title">Nuevo prospecto <span style={{ color: "#8e8e96", fontWeight: 400 }}>· todos los campos son opcionales</span></div>
                        <div className="form-grid">
                          <input className="input" placeholder="Nombre" value={leadForm.full_name} onChange={(e) => setLeadForm({ ...leadForm, full_name: e.target.value })} />
                          <input className="input" type="email" placeholder="Correo" value={leadForm.email} onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })} />
                          <input className="input" placeholder="Teléfono" value={leadForm.phone} onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })} />
                          <input className="input" placeholder="Empresa" value={leadForm.company} onChange={(e) => setLeadForm({ ...leadForm, company: e.target.value })} />
                          <input className="input" type="number" placeholder="Presupuesto" value={leadForm.estimated_budget} onChange={(e) => setLeadForm({ ...leadForm, estimated_budget: e.target.value })} />
                        </div>
                        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                          <button type="button" className="btn btn-ghost" onClick={() => setComposeLead(false)}>Cancelar</button>
                          <button type="submit" className="btn btn-primary">Guardar</button>
                        </div>
                      </form>
                    )}

                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ position: "relative" }}>
                        <Search size={14} style={{ position: "absolute", left: 11, top: 10, color: "#8e8e96" }} />
                        <input className="input" style={{ paddingLeft: 32 }} placeholder="Buscar por nombre, correo o empresa" value={leadSearch} onChange={(e) => setLeadSearch(e.target.value)} />
                      </div>
                      <div className="chips">
                        <button className={`chip ${leadStageFilter === "ALL" ? "active" : ""}`} onClick={() => setLeadStageFilter("ALL")}>Todos</button>
                        {LEAD_STAGES.map((s) => (
                          <button key={s} className={`chip ${leadStageFilter === s ? "active" : ""}`} onClick={() => setLeadStageFilter(s)}>{s} · {leads.filter((l) => l.stage === s).length}</button>
                        ))}
                      </div>
                    </div>

                    {leadView === "list" ? (
                      <div className="card">
                        {filteredLeads.length === 0 && <div className="empty">{t.emptyLeads}</div>}
                        {filteredLeads.map((l) => (
                          <div key={l.id} className={`row-item row-click ${selectedLeadId === l.id ? "selected" : ""}`} onClick={() => setSelectedLeadId(l.id)}>
                            <div style={{ display: "flex", alignItems: "center", gap: 11, minWidth: 0 }}>
                              <div className="avatar">{(l.full_name || "?").charAt(0).toUpperCase()}</div>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{l.full_name}</div>
                                <div style={{ fontSize: 11, color: "#8e8e96" }}>{l.company || l.email || "—"}</div>
                              </div>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                              {l.estimated_budget ? <span style={{ fontVariantNumeric: "tabular-nums", color: "#c7c7cc" }}>${Number(l.estimated_budget).toLocaleString()}</span> : null}
                              <span className={`badge ${l.stage === "Won" ? "badge-green" : "badge-accent"}`}>{l.stage}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="kanban">
                        {LEAD_STAGES.map((stage) => {
                          const items = filteredLeads.filter((l) => l.stage === stage);
                          return (
                            <div key={stage} className="kanban-col">
                              <div className="kanban-head"><span>{stage}</span><span style={{ color: "#8e8e96" }}>{items.length}</span></div>
                              <div className="kanban-body">
                                {items.map((l) => (
                                  <div key={l.id} className={`kanban-card ${selectedLeadId === l.id ? "selected" : ""}`} onClick={() => setSelectedLeadId(l.id)}>
                                    <div style={{ fontWeight: 500 }}>{l.full_name}</div>
                                    {l.company && <div style={{ fontSize: 11, color: "#8e8e96", marginTop: 2 }}>{l.company}</div>}
                                    {l.estimated_budget ? <div style={{ fontSize: 11, color: "#c7c7cc", marginTop: 6 }}>${Number(l.estimated_budget).toLocaleString()}</div> : null}
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                {/* ───── CALENDAR ───── */}
                {tab === "meetings" && (
                  <>
                    <div className="page-header">
                      <div className="cal-head" style={{ gap: 14 }}>
                        <h1 className="cal-title">{calMonth.toLocaleString(locale === "es" ? "es-MX" : "en-US", { month: "long", year: "numeric" })}</h1>
                      </div>
                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <button className={`btn btn-sm ${remindersEnabled ? "btn-primary" : ""}`} onClick={() => toggleReminders(!remindersEnabled)}>
                          {remindersEnabled ? <Bell size={13} /> : <BellOff size={13} />} {remindersEnabled ? "Recordatorios on" : "Recordatorios off"}
                        </button>
                        {remindersEnabled && (
                          <>
                            <select className="select" style={{ width: 118, height: 27, fontSize: 12 }} value={reminderMinutes} onChange={(e) => toggleReminders(true, Number(e.target.value))}>
                              <option value={15}>15 min antes</option><option value={30}>30 min antes</option><option value={60}>1 hora antes</option>
                            </select>
                            <button className="btn btn-sm" onClick={() => { sendTestNativeNotification(); notify("Notificación de prueba en 2s"); }}>Probar</button>
                          </>
                        )}
                        <div className="segmented">
                          <button onClick={() => setCalMonth(new Date(cy, cm - 1, 1))}><ChevronLeft size={14} /></button>
                          <button onClick={() => { const n = new Date(); setCalMonth(new Date(n.getFullYear(), n.getMonth(), 1)); setSelectedDay(todayStr); }}>{t.today}</button>
                          <button onClick={() => setCalMonth(new Date(cy, cm + 1, 1))}><ChevronRight size={14} /></button>
                        </div>
                      </div>
                    </div>

                    <div className="cal-frame">
                      <div className="cal-grid">
                        {(locale === "es" ? ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]).map((d) => (
                          <div key={d} className="cal-dow">{d}</div>
                        ))}
                        {cells.map((d) => {
                          const k = ymd(d); const ms = meetingsByDay[k] || [];
                          const isWknd = d.getDay() === 0 || d.getDay() === 6;
                          return (
                            <button key={k} onClick={() => setSelectedDay(k)}
                              className={`cal-cell ${isWknd ? "weekend" : ""} ${d.getMonth() !== cm ? "out" : ""} ${k === selectedDay ? "selected" : ""} ${k === todayStr ? "today" : ""}`}>
                              <div className="cal-num-row"><span className="cal-num">{d.getDate()}</span></div>
                              {ms.slice(0, 2).map((m) => <span key={m.id} className="cal-pill">{fmtTime(m.start_time)} {m.title}</span>)}
                              {ms.length > 2 && <span className="cal-more">+{ms.length - 2} más</span>}
                              {ms.length > 0 && <span className="cal-dot" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                {/* ───── CLIENTS ───── */}
                {tab === "clients" && (
                  <>
                    <div className="page-header">
                      <div><h1 className="page-title">{t.clients}</h1><p className="page-sub">{clients.length} activos</p></div>
                      <button className="btn btn-primary" onClick={() => setComposeClient(!composeClient)}><Plus size={14} /> {t.newClient}</button>
                    </div>
                    {composeClient && (
                      <form className="composer" onSubmit={createClient}>
                        <div className="composer-title">Nuevo cliente</div>
                        <div className="form-grid">
                          <input className="input" placeholder="Nombre" value={clientForm.full_name} onChange={(e) => setClientForm({ ...clientForm, full_name: e.target.value })} />
                          <input className="input" placeholder="Empresa" value={clientForm.company} onChange={(e) => setClientForm({ ...clientForm, company: e.target.value })} />
                          <input className="input" type="number" placeholder="Valor del contrato" value={clientForm.contract_value} onChange={(e) => setClientForm({ ...clientForm, contract_value: e.target.value })} />
                          <select className="select" value={clientForm.payment_status} onChange={(e) => setClientForm({ ...clientForm, payment_status: e.target.value })}>
                            {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </div>
                        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                          <button type="button" className="btn btn-ghost" onClick={() => setComposeClient(false)}>Cancelar</button>
                          <button type="submit" className="btn btn-primary">Guardar</button>
                        </div>
                      </form>
                    )}
                    <div className="card">
                      {clients.length === 0 && <div className="empty">{t.emptyClients}</div>}
                      {clients.map((c) => (
                        <div key={c.id} className="row-item">
                          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                            <div className="avatar">{(c.company || c.full_name || "?").charAt(0).toUpperCase()}</div>
                            <div><div style={{ fontWeight: 500 }}>{c.company || c.full_name}</div><div style={{ fontSize: 11, color: "#8e8e96" }}>{c.full_name} · {c.payment_status}</div></div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <span style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>${Number(c.contract_value || 0).toLocaleString()}</span>
                            <button className="btn btn-ghost icon-btn" onClick={() => deleteClient(c.id)}><Trash2 size={14} color="#ff5a52" /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* ───── PAYMENTS (Clean minimal, zero AI slop) ───── */}
                {tab === "payments" && (
                  <>
                    <div className="page-header">
                      <div><h1 className="page-title">{t.payments}</h1><p className="page-sub">{paymentLinks.length} links en Stripe</p></div>
                      {stripeRev.connected ? (
                        <button className="btn btn-primary" onClick={() => setComposePay(!composePay)}><Plus size={14} /> Nuevo link</button>
                      ) : (
                        <button className="btn btn-primary" onClick={() => setTab("settings")}>Conectar Stripe</button>
                      )}
                    </div>

                    {stripeRev.connected && composePay && (
                      <form onSubmit={createPaymentPage} className="pay-form">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                          <span style={{ fontWeight: 600, fontSize: 13 }}>Nuevo link de pago</span>
                          <div className="segmented">
                            <button type="button" className={payForm.billingType === "subscription" ? "active" : ""} onClick={() => setPayForm({ ...payForm, billingType: "subscription" })}>Suscripción</button>
                            <button type="button" className={payForm.billingType === "one_time" ? "active" : ""} onClick={() => setPayForm({ ...payForm, billingType: "one_time" })}>Pago único</button>
                          </div>
                        </div>

                        <div className="form-grid">
                          <div>
                            <label className="field-label">Concepto</label>
                            <input className="input" required placeholder="Ej. Retainer mensual" value={payForm.title} onChange={(e) => setPayForm({ ...payForm, title: e.target.value })} />
                          </div>
                          <div>
                            <label className="field-label">Monto</label>
                            <input className="input" type="number" step="0.01" required placeholder="0.00" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })} />
                          </div>
                          <div>
                            <label className="field-label">Moneda</label>
                            <select className="select" value={payForm.currency} onChange={(e) => setPayForm({ ...payForm, currency: e.target.value })}>
                              {CURRENCIES.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}
                            </select>
                          </div>
                          {payForm.billingType === "subscription" && (
                            <div>
                              <label className="field-label">Frecuencia</label>
                              <select className="select" value={payForm.billingInterval} onChange={(e) => setPayForm({ ...payForm, billingInterval: e.target.value as any })}>
                                <option value="month">Mensual</option>
                                <option value="year">Anual</option>
                                <option value="week">Semanal</option>
                              </select>
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="field-label">Descripción (opcional)</label>
                          <input className="input" placeholder="Detalle visible en Stripe" value={payForm.description} onChange={(e) => setPayForm({ ...payForm, description: e.target.value })} />
                        </div>

                        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                          <button type="button" className="btn btn-ghost" onClick={() => setComposePay(false)}>Cancelar</button>
                          <button type="submit" disabled={payLoading} className="btn btn-primary">{payLoading ? "Creando…" : "Crear link"}</button>
                        </div>
                      </form>
                    )}

                    <div className="card">
                      {paymentLinks.length === 0 && <div className="empty">{t.emptyPayments}</div>}
                      {paymentLinks.map((pl) => (
                        <div key={pl.id} className="row-item" style={{ flexWrap: "wrap" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                            <span className={`dot ${pl.is_active ? "dot-green" : "dot-gray"}`} />
                            <div>
                              <div style={{ fontWeight: 500, color: pl.is_active ? "#fff" : "#8e8e96" }}>{pl.title}</div>
                              <div style={{ fontSize: 11, color: "#8e8e96", fontVariantNumeric: "tabular-nums" }}>
                                ${Number(pl.amount).toLocaleString()} {pl.currency} · {pl.billing_type === "subscription" ? `cada ${pl.billing_interval === "month" ? "mes" : pl.billing_interval === "year" ? "año" : "semana"}` : "pago único"}
                              </div>
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 4 }}>
                            <button className="btn btn-sm" onClick={() => { navigator.clipboard.writeText(pl.url); notify("Link copiado"); }}><Copy size={12} /> Copiar</button>
                            <a className="btn btn-sm" href={pl.url} target="_blank" rel="noreferrer"><ExternalLink size={12} /></a>
                            <button className="btn btn-sm" onClick={async () => { await toggleOrDeletePaymentLink(pl.id, pl.stripe_payment_link_id, pl.is_active ? "deactivate" : "activate"); loadAll(); }}>{pl.is_active ? "Pausar" : "Activar"}</button>
                            <button className="btn btn-sm btn-ghost" onClick={async () => { await toggleOrDeletePaymentLink(pl.id, pl.stripe_payment_link_id, "delete"); notify("Link eliminado"); loadAll(); }}><Trash2 size={13} color="#ff5a52" /></button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* ───── INVOICES / FACTURAS ───── */}
                {tab === "invoices" && (() => {
                  const sub = invItems.reduce((s, it) => s + (Number(it.qty) || 1) * (Number(it.price) || 0), 0);
                  const iva = invTax ? sub * 0.16 : 0;
                  const total = sub + iva;
                  return (
                    <>
                      <div className="page-header">
                        <div><h1 className="page-title">{t.invoices}</h1><p className="page-sub">{invoices.length} emitidas</p></div>
                        <button className="btn btn-primary" onClick={() => setComposeInvoice(!composeInvoice)}><Plus size={14} /> {t.newInvoice}</button>
                      </div>

                      {composeInvoice && (
                        <form onSubmit={createInvoice} className="pay-form">
                          <div style={{ fontWeight: 600, fontSize: 13 }}>Nueva factura</div>
                          <div className="form-grid">
                            <div>
                              <label className="field-label">Cliente / Razón social</label>
                              <input className="input" placeholder="Nombre o empresa" value={invClient} onChange={(e) => setInvClient(e.target.value)} />
                            </div>
                            <div>
                              <label className="field-label">Correo (opcional)</label>
                              <input className="input" type="email" placeholder="cliente@empresa.com" value={invEmail} onChange={(e) => setInvEmail(e.target.value)} />
                            </div>
                            <div>
                              <label className="field-label">RFC / Tax ID (opcional)</label>
                              <input className="input" placeholder="XAXX010101000" value={invTaxId} onChange={(e) => setInvTaxId(e.target.value)} />
                            </div>
                            <div>
                              <label className="field-label">Fecha límite</label>
                              <input className="input" type="date" value={invDue} onChange={(e) => setInvDue(e.target.value)} />
                            </div>
                            <div>
                              <label className="field-label">Moneda</label>
                              <select className="select" value={invCurrency} onChange={(e) => setInvCurrency(e.target.value as any)}>
                                <option value="MXN">MXN</option><option value="USD">USD</option><option value="EUR">EUR</option>
                              </select>
                            </div>
                            <div>
                              <label className="field-label">IVA (16%)</label>
                              <button type="button" className={`btn ${invTax ? "btn-primary" : ""}`} style={{ width: "100%" }} onClick={() => setInvTax((x) => !x)}>
                                {invTax ? "Incluir IVA 16%" : "Sin IVA"}
                              </button>
                            </div>
                          </div>

                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            <label className="field-label" style={{ marginBottom: 0 }}>Conceptos</label>
                            {invItems.map((it, idx) => (
                              <div key={it.id} style={{ display: "grid", gridTemplateColumns: "1fr 68px 110px 30px", gap: 8, alignItems: "center" }}>
                                <input className="input" placeholder="Descripción" value={it.desc} onChange={(e) => setInvItems((p) => p.map((x, i) => i === idx ? { ...x, desc: e.target.value } : x))} />
                                <input className="input" type="number" min={1} value={it.qty} onChange={(e) => setInvItems((p) => p.map((x, i) => i === idx ? { ...x, qty: Number(e.target.value) || 1 } : x))} />
                                <input className="input" type="number" step="0.01" placeholder="Precio" value={it.price || ""} onChange={(e) => setInvItems((p) => p.map((x, i) => i === idx ? { ...x, price: Number(e.target.value) || 0 } : x))} />
                                <button type="button" className="btn btn-ghost icon-btn" onClick={() => setInvItems((p) => p.length > 1 ? p.filter((_, i) => i !== idx) : p)}><Trash2 size={13} color="#ff5a52" /></button>
                              </div>
                            ))}
                            <div>
                              <button type="button" className="btn btn-sm" onClick={() => setInvItems((p) => [...p, { id: crypto.randomUUID(), desc: "", qty: 1, price: 0 }])}>
                                <Plus size={12} /> Agregar concepto
                              </button>
                            </div>
                          </div>

                          <input className="input" placeholder="Notas o datos bancarios (opcional)" value={invNotes} onChange={(e) => setInvNotes(e.target.value)} />

                          <div style={{ borderTop: "1px solid var(--border)", paddingTop: 12, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                            <div style={{ fontVariantNumeric: "tabular-nums" }}>
                              <span style={{ color: "#8e8e96", fontSize: 12 }}>Total: </span>
                              <span style={{ fontSize: 18, fontWeight: 700 }}>${total.toLocaleString()} {invCurrency}</span>
                              {invTax && <span style={{ color: "#8e8e96", fontSize: 11, marginLeft: 6 }}>(incluye IVA)</span>}
                            </div>
                            <div style={{ display: "flex", gap: 8 }}>
                              <button type="button" className="btn btn-ghost" onClick={() => setComposeInvoice(false)}>Cancelar</button>
                              <button type="submit" className="btn btn-primary">Guardar factura</button>
                            </div>
                          </div>
                        </form>
                      )}

                      <div className="card">
                        {invoices.length === 0 && <div className="empty">{t.emptyInvoices}</div>}
                        {invoices.map((inv) => {
                          const dotCls = inv.status === "Pagada" ? "dot-green" : inv.status === "Vencida" ? "dot-red" : inv.status === "Enviada" ? "dot-amber" : "dot-gray";
                          return (
                            <div key={inv.id} className="row-item" style={{ flexWrap: "wrap" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <span className={`dot ${dotCls}`} />
                                <div>
                                  <div style={{ fontWeight: 500 }}>{inv.invoice_number} · {inv.client_name}</div>
                                  <div style={{ fontSize: 11, color: "#8e8e96", fontVariantNumeric: "tabular-nums" }}>
                                    ${Number(inv.total || 0).toLocaleString()} {inv.currency}{inv.due_date ? ` · Vence ${inv.due_date}` : ""}
                                  </div>
                                </div>
                              </div>
                              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                                <select className="select" style={{ width: 108, height: 27, fontSize: 12 }} value={inv.status} onChange={(e) => updateInvoiceStatus(inv.id, e.target.value)}>
                                  <option value="Borrador">Borrador</option>
                                  <option value="Enviada">Enviada</option>
                                  <option value="Pagada">Pagada</option>
                                  <option value="Vencida">Vencida</option>
                                </select>
                                <button className="btn btn-sm" onClick={() => printInvoice(inv)} title="Imprimir / PDF"><Printer size={12} /> PDF</button>
                                <button className="btn btn-sm" onClick={() => invoiceToStripeLink(inv)}>Cobrar</button>
                                <button className="btn btn-sm btn-ghost" onClick={() => deleteInvoice(inv.id)}><Trash2 size={13} color="#ff5a52" /></button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  );
                })()}

                {/* ───── TASKS ───── */}
                {tab === "tasks" && (
                  <>
                    <div className="page-header"><div><h1 className="page-title">{t.tasks}</h1><p className="page-sub">{tasks.filter((x) => x.status !== "Done").length} pendientes</p></div></div>
                    <form onSubmit={addTask} style={{ display: "flex", gap: 8 }}>
                      <input className="input" placeholder="Agregar tarea…" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} />
                      <button type="submit" className="btn btn-primary"><Plus size={14} /></button>
                    </form>
                    <div className="card">
                      {tasks.length === 0 && <div className="empty">{t.emptyTasks}</div>}
                      {tasks.map((tk) => (
                        <div key={tk.id} className="row-item">
                          <button onClick={() => toggleTask(tk)} style={{ display: "flex", alignItems: "center", gap: 11, background: "none", border: "none", color: "#fff", cursor: "pointer", fontSize: 13 }}>
                            {tk.status === "Done" ? <CheckCircle2 size={17} color="#0a84ff" /> : <Circle size={17} color="#5f5f67" />}
                            <span style={{ textDecoration: tk.status === "Done" ? "line-through" : "none", color: tk.status === "Done" ? "#8e8e96" : "#fff" }}>{tk.title}</span>
                          </button>
                          <button className="btn btn-ghost icon-btn" onClick={() => deleteTask(tk.id)}><Trash2 size={14} color="#ff5a52" /></button>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* ───── SETTINGS ───── */}
                {tab === "settings" && (
                  <>
                    <div className="page-header"><div><h1 className="page-title">{t.settings}</h1></div></div>

                    <div>
                      <div className="section-title">Notificaciones</div>
                      <div className="card card-pad" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                        <div><div style={{ fontWeight: 500 }}>Recordatorios de reuniones</div><div style={{ color: "#8e8e96", fontSize: 12, marginTop: 2 }}>Notificación nativa en Mac y iPhone</div></div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <select className="select" style={{ width: 128 }} value={reminderMinutes} onChange={(e) => toggleReminders(remindersEnabled, Number(e.target.value))}>
                            <option value={15}>15 min antes</option><option value={30}>30 min antes</option><option value={60}>1 hora antes</option>
                          </select>
                          <button className="btn" onClick={() => { sendTestNativeNotification(); notify("Notificación de prueba en 2s"); }}>Probar</button>
                          <button className={`btn ${remindersEnabled ? "btn-primary" : ""}`} onClick={() => toggleReminders(!remindersEnabled)}>{remindersEnabled ? "Activados" : "Desactivados"}</button>
                        </div>
                      </div>
                    </div>

                    <form onSubmit={saveAgencySettings}>
                      <div className="section-title">Agencia e idioma</div>
                      <div className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        <div style={{ display: "flex", gap: 8 }}>
                          <input className="input" value={agencyNameDraft} onChange={(e) => setAgencyNameDraft(e.target.value)} placeholder="Nombre de la agencia" />
                          <button type="submit" className="btn btn-primary">Guardar</button>
                        </div>
                        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <div className="segmented">
                            <button type="button" className={locale === "es" ? "active" : ""} onClick={() => { setLocale("es"); localStorage.setItem("atelier_lang", "es"); }}>Español</button>
                            <button type="button" className={locale === "en" ? "active" : ""} onClick={() => { setLocale("en"); localStorage.setItem("atelier_lang", "en"); }}>English</button>
                          </div>
                          <button type="button" className="btn btn-ghost btn-danger" style={{ marginLeft: "auto" }} onClick={logout}><LogOut size={13} /> {t.signOut}</button>
                        </div>
                      </div>
                    </form>

                    <div>
                      <div className="section-title">Stripe</div>
                      <div className="card card-pad">
                        {stripeRev.connected ? (
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                                <span style={{ fontWeight: 500 }}>{stripeRev.accountName}</span>
                                <div className="segmented">
                                  {(["MXN", "USD"] as const).map((c) => (
                                    <button key={c} type="button" className={revCurrency === c ? "active" : ""} onClick={() => { setRevCurrency(c); localStorage.setItem("atelier_rev_curr", c); }}>{c}</button>
                                  ))}
                                </div>
                              </div>
                              <div style={{ fontSize: 12, color: "#8e8e96", marginTop: 6 }}>
                                Ingresos ${sel.grossRevenue.toLocaleString()} · Disponible ${sel.availableBalance.toLocaleString()} · Pendiente ${sel.pendingBalance.toLocaleString()} {revCurrency} · 1 USD = {stripeRev.usdToMxnRate} MXN
                              </div>
                            </div>
                            <button className="btn btn-danger" onClick={async () => { await disconnectStripeKey(); notify("Stripe desconectado"); loadAll(); }}>Desconectar</button>
                          </div>
                        ) : (
                          <form onSubmit={handleConnectStripe} style={{ display: "flex", gap: 8 }}>
                            <input className="input" type="password" required placeholder="sk_live_… o rk_live_…" value={stripeKeyInput} onChange={(e) => setStripeKeyInput(e.target.value)} />
                            <button type="submit" className="btn btn-primary">Conectar</button>
                          </form>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* ───── Docked right sidebar: Day (calendar) ───── */}
          {dayDockOpen && (
            <Dock title={dayHeader} sub={`${dayMeetings.length} ${dayMeetings.length === 1 ? "reunión" : "reuniones"}`} onClose={() => setSelectedDay(null)}>
              <form onSubmit={createMeeting} style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                <div className="section-title" style={{ marginBottom: 0 }}>Nueva reunión</div>
                <input className="input" placeholder="Título (opcional)" value={mForm.title} onChange={(e) => setMForm({ ...mForm, title: e.target.value })} />
                <input className="input" placeholder="Con quién (opcional)" value={mForm.client_name} onChange={(e) => setMForm({ ...mForm, client_name: e.target.value })} />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <div><label className="field-label">Hora</label><input className="input" type="time" step={900} value={mForm.time} onChange={(e) => setMForm({ ...mForm, time: e.target.value })} /></div>
                  <div><label className="field-label">Duración</label>
                    <select className="select" value={mForm.duration} onChange={(e) => setMForm({ ...mForm, duration: Number(e.target.value) })}>
                      <option value={15}>15 min</option><option value={30}>30 min</option><option value={45}>45 min</option>
                      <option value={60}>1 hora</option><option value={90}>1.5 horas</option><option value={120}>2 horas</option>
                    </select></div>
                </div>
                <button type="submit" className="btn btn-primary"><Plus size={14} /> Agendar a las {mForm.time}</button>
              </form>

              <div>
                <div className="section-title">Horario del día · toca una hora para elegirla</div>
                <div className="timeline">
                  {HOURS.map((h) => {
                    const inHour = dayMeetings.filter((m) => {
                      const hh = new Date(m.start_time).getHours();
                      return hh === h || (h === HOURS[0] && hh < h) || (h === HOURS[HOURS.length - 1] && hh > h);
                    });
                    const picked = mForm.time.slice(0, 2) === pad(h);
                    return (
                      <div key={h} className="tl-row">
                        <div className="tl-time">{hourLabel(h)}</div>
                        <div className={`tl-slot ${picked && inHour.length === 0 ? "picked" : ""}`} onClick={() => setMForm({ ...mForm, time: `${pad(h)}:00` })}>
                          {inHour.map((m) => (
                            <div key={m.id} className={`tl-event ${m.status === "completed" ? "done" : ""}`} onClick={(e) => e.stopPropagation()}>
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.title}</div>
                                <div style={{ fontSize: 11, color: "#8e8e96" }}>{fmtTime(m.start_time)} – {fmtTime(m.end_time)}</div>
                              </div>
                              <div style={{ display: "flex", gap: 2 }}>
                                {m.status !== "completed" && <button className="btn btn-ghost icon-btn" onClick={() => updateMeetingStatus(m.id, "completed")}><CheckCircle2 size={14} /></button>}
                                <button className="btn btn-ghost icon-btn" onClick={() => deleteMeeting(m.id)}><Trash2 size={13} color="#ff5a52" /></button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </Dock>
          )}

          {/* ───── Docked right sidebar: Lead detail ───── */}
          {leadDockOpen && selectedLead && (
            <Dock title={selectedLead.full_name} sub={selectedLead.company || selectedLead.email || "Prospecto"} onClose={() => setSelectedLeadId(null)}>
              <div>
                <label className="field-label">Etapa</label>
                <select className="select" value={selectedLead.stage} onChange={(e) => updateLeadStage(selectedLead.id, e.target.value)}>
                  {LEAD_STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
              <div className="card">
                {[["Correo", selectedLead.email], ["Teléfono", selectedLead.phone], ["Empresa", selectedLead.company],
                  ["Presupuesto", selectedLead.estimated_budget ? `$${Number(selectedLead.estimated_budget).toLocaleString()}` : ""]].map(([k, v]) => (
                  <div key={k as string} className="row-item" style={{ padding: "9px 14px" }}>
                    <span style={{ color: "#8e8e96" }}>{k}</span><span style={{ textAlign: "right" }}>{v || "—"}</span>
                  </div>
                ))}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {selectedLead.stage !== "Won" && <button className="btn btn-primary" style={{ flex: 1 }} onClick={() => convertLead(selectedLead)}>Convertir en cliente</button>}
                <button className="btn btn-danger" onClick={() => deleteLead(selectedLead.id)}><Trash2 size={14} /> Eliminar</button>
              </div>
              <div>
                <div className="section-title">Notas</div>
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <input className="input" placeholder="Escribe una nota…" value={leadNoteDraft} onChange={(e) => setLeadNoteDraft(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") addLeadNote(selectedLead.id); }} />
                  <button className="btn" onClick={() => addLeadNote(selectedLead.id)}>Añadir</button>
                </div>
                {leadNotes.filter((n) => n.lead_id === selectedLead.id).map((n) => (
                  <div key={n.id} style={{ padding: "9px 0", borderTop: "1px solid var(--border)" }}>
                    <div>{n.content}</div>
                    <div style={{ fontSize: 11, color: "#5f5f67", marginTop: 3 }}>{new Date(n.created_at).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            </Dock>
          )}
        </div>

        <nav className="mobile-tabs">
          {mobileTabs.map((tid) => {
            const item = navItems.find((n) => n.id === tid)!; const Icon = item.icon;
            return (
              <button key={item.id} onClick={() => setTab(item.id)} className={`mobile-tab ${tab === item.id ? "active" : ""}`}>
                <Icon size={19} /><span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {toastMsg && <div className="toast">{toastMsg}</div>}
    </div>
  );
}
