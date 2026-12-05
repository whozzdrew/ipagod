"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

export type Locale = "en" | "es";

export const TRANSLATIONS = {
  en: {
    // Navigation
    nav_overview: "Overview",
    nav_leads: "Leads",
    nav_meetings: "Meetings",
    nav_clients: "Clients",
    nav_payments: "Payments",
    nav_tasks: "Tasks",
    nav_manage: "Manage",
    nav_availability: "Availability",
    nav_team: "Team",
    nav_settings: "Settings",
    nav_translations: "Language",
    nav_booking_page: "Booking Page",
    search_placeholder: "Search",
    reminders: "Reminders",

    // Overview
    overview_title: "Overview",
    overview_subtitle: "Live metrics from your workspace.",
    btn_booking_link: "Booking Link",
    btn_schedule: "Schedule",
    btn_new_lead: "New Lead",
    metric_leads: "Total Leads",
    metric_upcoming: "Upcoming Calls",
    metric_conversion: "Conversion",
    metric_clients: "Active Clients",
    metric_revenue: "Revenue",
    metric_stripe_revenue: "Stripe Revenue",
    upcoming_meetings: "Upcoming Meetings",
    recent_leads: "Recent Leads",
    recent_activity: "Recent Activity",
    empty_meetings: "No upcoming meetings scheduled.",
    empty_leads: "No leads yet.",
    empty_activity: "Activity will appear here as you manage leads, meetings, and clients.",

    // Pages
    leads_title: "Leads",
    leads_subtitle: "Track prospects through your pipeline and convert won deals to clients.",
    meetings_title: "Meetings",
    meetings_subtitle: "Schedule calls, track outcomes, and switch between calendar views.",
    clients_title: "Clients",
    clients_subtitle: "Active accounts, contract values, and project delivery.",
    payments_title: "Payment Pages",
    payments_subtitle: "Generate hosted Stripe checkout links for one-time invoices or recurring subscriptions.",
    tasks_title: "Tasks",
    tasks_subtitle: "Follow-ups, meeting preparation, and client deliverables.",
    availability_title: "Availability",
    availability_subtitle: "Working hours, blocked dates, meeting types, and booking questions.",
    team_title: "Team",
    team_subtitle: "Members, roles, and workload distribution.",
    settings_title: "Settings",
    settings_subtitle: "Agency branding, public booking page, and external integrations.",
    translations_title: "Language & Translations",
    translations_subtitle: "Switch the workspace between English and Spanish.",
  },
  es: {
    // Navigation
    nav_overview: "Resumen",
    nav_leads: "Prospectos",
    nav_meetings: "Reuniones",
    nav_clients: "Clientes",
    nav_payments: "Pagos",
    nav_tasks: "Tareas",
    nav_manage: "Configurar",
    nav_availability: "Disponibilidad",
    nav_team: "Equipo",
    nav_settings: "Ajustes",
    nav_translations: "Idioma",
    nav_booking_page: "Página de Reservas",
    search_placeholder: "Buscar",
    reminders: "Recordatorios",

    // Overview
    overview_title: "Resumen",
    overview_subtitle: "Métricas en vivo de tu espacio de trabajo.",
    btn_booking_link: "Enlace de Reserva",
    btn_schedule: "Agendar",
    btn_new_lead: "Nuevo Prospecto",
    metric_leads: "Prospectos",
    metric_upcoming: "Próximas Llamadas",
    metric_conversion: "Conversión",
    metric_clients: "Clientes Activos",
    metric_revenue: "Ingresos",
    metric_stripe_revenue: "Ingresos Stripe",
    upcoming_meetings: "Próximas Reuniones",
    recent_leads: "Prospectos Recientes",
    recent_activity: "Actividad Reciente",
    empty_meetings: "No hay reuniones próximas programadas.",
    empty_leads: "Aún no hay prospectos.",
    empty_activity: "La actividad aparecerá aquí conforme gestiones prospectos, reuniones y clientes.",

    // Pages
    leads_title: "Prospectos",
    leads_subtitle: "Gestiona tu embudo de ventas y convierte prospectos en clientes.",
    meetings_title: "Reuniones",
    meetings_subtitle: "Agenda llamadas, registra resultados y cambia de vista de calendario.",
    clients_title: "Clientes",
    clients_subtitle: "Cuentas activas, contratos y entrega de proyectos.",
    payments_title: "Páginas de Pago",
    payments_subtitle: "Genera enlaces de pago en Stripe para cobros únicos o suscripciones recurrentes.",
    tasks_title: "Tareas",
    tasks_subtitle: "Seguimientos, preparación de reuniones y entregables.",
    availability_title: "Disponibilidad",
    availability_subtitle: "Horarios laborales, días bloqueados, tipos de reunión y preguntas.",
    team_title: "Equipo",
    team_subtitle: "Miembros, roles y distribución de trabajo.",
    settings_title: "Ajustes",
    settings_subtitle: "Marca de la agencia, página de reservas e integraciones externas.",
    translations_title: "Idioma y Traducciones",
    translations_subtitle: "Cambia el idioma de la aplicación entre Inglés y Español.",
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.en;

interface I18nContextValue {
  locale: Locale;
  setLocale: (loc: Locale) => void;
  t: (key: TranslationKey) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  setLocale: () => {},
  t: (key) => TRANSLATIONS.en[key],
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    try {
      const saved = localStorage.getItem("atelier_locale");
      if (saved === "es" || saved === "en") {
        setLocaleState(saved);
        document.documentElement.lang = saved;
      }
    } catch {
      // ignore
    }
  }, []);

  function setLocale(loc: Locale) {
    setLocaleState(loc);
    try {
      localStorage.setItem("atelier_locale", loc);
      document.documentElement.lang = loc;
    } catch {
      // ignore
    }
  }

  function t(key: TranslationKey): string {
    return TRANSLATIONS[locale][key] || TRANSLATIONS.en[key];
  }

  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
