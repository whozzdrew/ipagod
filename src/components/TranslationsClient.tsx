"use client";

import React from "react";
import { Languages, Check } from "lucide-react";
import { TRANSLATIONS, useI18n, type Locale, type TranslationKey } from "@/lib/i18n";
import { useToast } from "./ToastProvider";

const LANGUAGES: Array<{ code: Locale; name: string; native: string }> = [
  { code: "en", name: "English", native: "English (US)" },
  { code: "es", name: "Spanish", native: "Español" },
];

export function TranslationsClient() {
  const { locale, setLocale, t } = useI18n();
  const { toast } = useToast();

  function selectLanguage(code: Locale) {
    setLocale(code);
    toast(code === "es" ? "Idioma cambiado a Español" : "Language switched to English");
  }

  const keys = Object.keys(TRANSLATIONS.en) as TranslationKey[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em]">
          {t("translations_title")}
        </h1>
        <p className="text-[13px] text-[#6e6e73] dark:text-[#98989d]">
          {t("translations_subtitle")}
        </p>
      </div>

      {/* Language Selector */}
      <div className="mac-group divide-y divide-black/[0.05] dark:divide-white/[0.06]">
        {LANGUAGES.map((lang) => {
          const active = locale === lang.code;
          return (
            <button
              key={lang.code}
              onClick={() => selectLanguage(lang.code)}
              className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition"
            >
              <div className="flex items-center gap-3">
                <Languages className="h-4 w-4 text-[#007aff]" />
                <div>
                  <p className="text-[13px] font-medium">{lang.native}</p>
                  <p className="text-[11px] text-[#86868b]">{lang.name}</p>
                </div>
              </div>
              {active && <Check className="h-4 w-4 text-[#007aff]" />}
            </button>
          );
        })}
      </div>

      {/* Dictionary Reference */}
      <div className="mac-group p-5 space-y-3">
        <h2 className="text-[14px] font-semibold">
          {locale === "es" ? "Diccionario Inglés / Español" : "English / Spanish Dictionary"}
        </h2>
        <div className="overflow-x-auto text-[12px]">
          <table className="w-full text-left">
            <thead className="border-b border-black/[0.06] dark:border-white/[0.07] text-[#6e6e73]">
              <tr>
                <th className="py-2 pr-4 font-medium">Key</th>
                <th className="py-2 pr-4 font-medium">English</th>
                <th className="py-2 font-medium">Español</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
              {keys.map((k) => (
                <tr key={k}>
                  <td className="py-2 pr-4 font-mono text-[11px] text-[#86868b]">{k}</td>
                  <td className="py-2 pr-4">{TRANSLATIONS.en[k]}</td>
                  <td className="py-2">{TRANSLATIONS.es[k]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
