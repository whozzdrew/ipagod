"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutGrid,
  Users,
  Calendar,
  Clock,
  Briefcase,
  CheckSquare,
  CreditCard,
  UserCog,
  Settings,
  Languages,
  ArrowUpRight,
  Search,
  Bell,
  Moon,
  Sun,
  LogOut,
  Menu,
  X,
} from "lucide-react";
import type { SessionUser } from "@/lib/types";
import { useI18n, type TranslationKey } from "@/lib/i18n";

const WORKSPACE_NAV: Array<{ href: string; key: TranslationKey; icon: React.ComponentType<{ className?: string }> }> = [
  { href: "/", key: "nav_overview", icon: LayoutGrid },
  { href: "/leads", key: "nav_leads", icon: Users },
  { href: "/meetings", key: "nav_meetings", icon: Calendar },
  { href: "/clients", key: "nav_clients", icon: Briefcase },
  { href: "/payments", key: "nav_payments", icon: CreditCard },
  { href: "/tasks", key: "nav_tasks", icon: CheckSquare },
];

const CONFIG_NAV: Array<{ href: string; key: TranslationKey; icon: React.ComponentType<{ className?: string }> }> = [
  { href: "/availability", key: "nav_availability", icon: Clock },
  { href: "/team", key: "nav_team", icon: UserCog },
  { href: "/translations", key: "nav_translations", icon: Languages },
  { href: "/settings", key: "nav_settings", icon: Settings },
];

interface SearchResults {
  leads: Array<{ id: string; full_name: string; company: string | null; stage: string }>;
  clients: Array<{ id: string; full_name: string; company: string | null }>;
  meetings: Array<{ id: string; title: string; start_time: string }>;
  tasks: Array<{ id: string; title: string; priority: string }>;
}

export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { locale, setLocale, t } = useI18n();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [agencyName, setAgencyName] = useState("My Agency");
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults>({
    leads: [],
    clients: [],
    meetings: [],
    tasks: [],
  });
  const [reminders, setReminders] = useState<{
    unresponsiveLeads: Array<{ id: string; full_name: string; company: string | null }>;
    proposalsNeedingFollowUp: Array<{ id: string; full_name: string; company: string | null }>;
    meetingsNeedingPrep: Array<{ id: string; title: string; start_time: string }>;
  } | null>(null);

  useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
    fetch("/api/auth/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.agencyName) setAgencyName(d.agencyName);
      })
      .catch(() => {});
  }, [pathname]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
      if (e.key === "Escape") {
        setCmdOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!cmdOpen) return;
    const t = setTimeout(async () => {
      if (!query.trim()) {
        setResults({ leads: [], clients: [], meetings: [], tasks: [] });
        return;
      }
      const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
      if (res.ok) setResults(await res.json());
    }, 150);
    return () => clearTimeout(t);
  }, [query, cmdOpen]);

  useEffect(() => {
    fetch("/api/tasks")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.reminders) setReminders(d.reminders);
      })
      .catch(() => {});
  }, [pathname]);

  function toggleDark() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  const totalNotifs = reminders
    ? reminders.unresponsiveLeads.length +
      reminders.proposalsNeedingFollowUp.length +
      reminders.meetingsNeedingPrep.length
    : 0;

  return (
    <div className="min-h-screen flex bg-[#f5f5f7]/70 dark:bg-[#18181a]/75 text-[#1d1d1f] dark:text-[#f5f5f7]">
      {/* Translucent macOS Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[220px] border-r border-black/[0.07] dark:border-white/[0.08] bg-[#f5f5f7]/80 dark:bg-[#1c1c1e]/80 backdrop-blur-xl flex flex-col select-none transition-transform lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Space for native macOS traffic lights */}
        <div className="pt-11 pb-3 px-3.5 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 min-w-0">
            <span className="h-5 w-5 rounded-[5px] bg-[#007aff] text-white flex items-center justify-center text-[11px] font-semibold shrink-0">
              {agencyName.charAt(0).toUpperCase()}
            </span>
            <span className="font-semibold text-[13px] tracking-[-0.01em] truncate">
              {agencyName}
            </span>
          </Link>
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden text-[#6e6e73]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Spotlight Search */}
        <div className="px-3 pb-3">
          <button
            onClick={() => setCmdOpen(true)}
            className="w-full h-7 px-2.5 rounded-[7px] bg-black/[0.055] dark:bg-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.11] flex items-center justify-between text-[12px] text-[#6e6e73] dark:text-[#98989d] transition"
          >
            <span className="flex items-center gap-1.5">
              <Search className="h-3.5 w-3.5" />
              {t("search_placeholder")}
            </span>
            <span className="text-[10px] opacity-70">⌘K</span>
          </button>
        </div>

        <nav className="flex-1 px-2.5 space-y-5 overflow-y-auto">
          <div className="space-y-0.5">
            {WORKSPACE_NAV.map((item) => {
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 px-2.5 h-[30px] rounded-[7px] text-[13px] transition-colors ${
                    active
                      ? "bg-black/[0.075] dark:bg-white/[0.12] text-[#1d1d1f] dark:text-white font-medium"
                      : "text-[#3a3a3c] dark:text-[#a1a1a6] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                  }`}
                >
                  <Icon
                    className={`h-[15px] w-[15px] shrink-0 ${
                      active
                        ? "text-[#007aff] dark:text-[#0a84ff]"
                        : "text-[#6e6e73] dark:text-[#8e8e93]"
                    }`}
                  />
                  <span>{t(item.key)}</span>
                </Link>
              );
            })}
          </div>

          <div className="space-y-0.5">
            <p className="px-2.5 pb-1 text-[11px] font-medium text-[#86868b] dark:text-[#636366]">
              {t("nav_manage")}
            </p>
            {CONFIG_NAV.map((item) => {
              const active = pathname.startsWith(item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 px-2.5 h-[30px] rounded-[7px] text-[13px] transition-colors ${
                    active
                      ? "bg-black/[0.075] dark:bg-white/[0.12] text-[#1d1d1f] dark:text-white font-medium"
                      : "text-[#3a3a3c] dark:text-[#a1a1a6] hover:bg-black/[0.04] dark:hover:bg-white/[0.05]"
                  }`}
                >
                  <Icon
                    className={`h-[15px] w-[15px] shrink-0 ${
                      active
                        ? "text-[#007aff] dark:text-[#0a84ff]"
                        : "text-[#6e6e73] dark:text-[#8e8e93]"
                    }`}
                  />
                  <span>{t(item.key)}</span>
                </Link>
              );
            })}
            <Link
              href="/book"
              target="_blank"
              className="flex items-center justify-between px-2.5 h-[30px] rounded-[7px] text-[13px] text-[#007aff] dark:text-[#0a84ff] hover:bg-[#007aff]/[0.08] transition-colors"
            >
              <span>{t("nav_booking_page")}</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </nav>

        {/* Footer */}
        <div className="p-3 border-t border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[12px] font-medium truncate">{user.name}</p>
            <p className="text-[11px] text-[#6e6e73] dark:text-[#8e8e93] truncate">
              {user.role}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setLocale(locale === "en" ? "es" : "en")}
              title="Switch language (EN / ES)"
              className="px-1.5 h-6 rounded-[5px] text-[11px] font-semibold text-[#6e6e73] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
            >
              {locale.toUpperCase()}
            </button>
            <button
              onClick={toggleDark}
              title="Toggle appearance"
              className="p-1.5 rounded-[6px] text-[#6e6e73] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
            >
              {dark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
            <button
              onClick={handleLogout}
              title="Sign out"
              className="p-1.5 rounded-[6px] text-[#6e6e73] hover:bg-black/[0.06] dark:hover:bg-white/[0.08]"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Pane */}
      <div className="flex-1 flex flex-col min-w-0 bg-white dark:bg-[#161618]">
        <header className="h-12 px-6 lg:px-8 border-b border-black/[0.06] dark:border-white/[0.07] flex items-center justify-between sticky top-0 z-30 bg-white/85 dark:bg-[#161618]/85 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 rounded-[6px] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <span className="text-[12px] text-[#86868b] dark:text-[#8e8e93]">
              {new Date().toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </span>
          </div>

          <div className="flex items-center gap-1.5 relative">
            <button
              onClick={() => setNotifOpen((p) => !p)}
              className="relative h-7 px-2 rounded-[6px] hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#6e6e73] dark:text-[#98989d] inline-flex items-center gap-1.5 text-[12px]"
              title="Reminders"
            >
              <Bell className="h-3.5 w-3.5" />
              {totalNotifs > 0 && (
                <span className="h-4 min-w-4 px-1 rounded-full bg-[#007aff] text-white text-[10px] font-medium flex items-center justify-center tabular-nums">
                  {totalNotifs}
                </span>
              )}
            </button>

            {notifOpen && reminders && (
              <div className="absolute right-0 top-10 w-80 rounded-[12px] border border-black/[0.09] dark:border-white/[0.1] bg-white dark:bg-[#1e1e20] shadow-xl p-3 z-50">
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-black/[0.06] dark:border-white/[0.08]">
                  <span className="text-[12px] font-semibold">Reminders</span>
                  <button
                    onClick={() => setNotifOpen(false)}
                    className="text-[#86868b] hover:text-[#1d1d1f]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="space-y-1.5 max-h-72 overflow-y-auto text-[12px]">
                  {reminders.meetingsNeedingPrep.map((m) => (
                    <Link
                      key={m.id}
                      href="/meetings"
                      onClick={() => setNotifOpen(false)}
                      className="block p-2 rounded-[8px] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                    >
                      <p className="font-medium">Upcoming meeting</p>
                      <p className="text-[#6e6e73] truncate">{m.title}</p>
                    </Link>
                  ))}
                  {reminders.proposalsNeedingFollowUp.map((l) => (
                    <Link
                      key={l.id}
                      href="/leads"
                      onClick={() => setNotifOpen(false)}
                      className="block p-2 rounded-[8px] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                    >
                      <p className="font-medium">Proposal follow-up</p>
                      <p className="text-[#6e6e73] truncate">{l.full_name}</p>
                    </Link>
                  ))}
                  {reminders.unresponsiveLeads.map((l) => (
                    <Link
                      key={l.id}
                      href="/leads"
                      onClick={() => setNotifOpen(false)}
                      className="block p-2 rounded-[8px] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                    >
                      <p className="font-medium">Needs response</p>
                      <p className="text-[#6e6e73] truncate">{l.full_name}</p>
                    </Link>
                  ))}
                  {totalNotifs === 0 && (
                    <p className="text-[#86868b] py-5 text-center">
                      No pending reminders.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1 px-6 py-6 lg:px-8 lg:py-7 max-w-[1260px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Spotlight Command Menu (⌘K) */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/25 backdrop-blur-xs flex items-start justify-center pt-24 px-4"
          onClick={() => setCmdOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-[14px] border border-black/[0.1] dark:border-white/[0.12] bg-white/95 dark:bg-[#1e1e20]/95 backdrop-blur-xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 h-12 border-b border-black/[0.07] dark:border-white/[0.08]">
              <Search className="h-4 w-4 text-[#86868b]" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search leads, clients, meetings, tasks..."
                className="flex-1 bg-transparent text-[14px] outline-none"
              />
              <span className="text-[11px] text-[#86868b]">ESC</span>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 text-[13px]">
              {!query.trim() ? (
                <div className="space-y-0.5">
                  {[...WORKSPACE_NAV, ...CONFIG_NAV].map((item) => (
                    <button
                      key={item.href}
                      onClick={() => {
                        router.push(item.href);
                        setCmdOpen(false);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-[8px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] text-left"
                    >
                      <item.icon className="h-4 w-4 text-[#6e6e73]" />
                      {t(item.key)}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="space-y-1">
                  {results.leads.map((l) => (
                    <button
                      key={l.id}
                      onClick={() => {
                        router.push(`/leads?highlight=${l.id}`);
                        setCmdOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-[8px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] text-left"
                    >
                      <span>{l.full_name}</span>
                      <span className="text-[11px] text-[#86868b]">{l.stage}</span>
                    </button>
                  ))}
                  {results.meetings.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => {
                        router.push("/meetings");
                        setCmdOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-[8px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] text-left"
                    >
                      <span className="truncate">{m.title}</span>
                      <span className="text-[11px] text-[#86868b]">Meeting</span>
                    </button>
                  ))}
                  {results.clients.map((c) => (
                    <button
                      key={c.id}
                      onClick={() => {
                        router.push("/clients");
                        setCmdOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-[8px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] text-left"
                    >
                      <span>{c.company || c.full_name}</span>
                      <span className="text-[11px] text-[#86868b]">Client</span>
                    </button>
                  ))}
                  {results.tasks.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => {
                        router.push("/tasks");
                        setCmdOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-3 py-2 rounded-[8px] hover:bg-black/[0.05] dark:hover:bg-white/[0.07] text-left"
                    >
                      <span>{t.title}</span>
                      <span className="text-[11px] text-[#86868b]">Task</span>
                    </button>
                  ))}
                  {results.leads.length === 0 &&
                    results.clients.length === 0 &&
                    results.meetings.length === 0 &&
                    results.tasks.length === 0 && (
                      <p className="text-center py-6 text-[12px] text-[#86868b]">
                        No results for &ldquo;{query}&rdquo;
                      </p>
                    )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
