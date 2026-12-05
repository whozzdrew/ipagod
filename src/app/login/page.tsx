"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function LoginPage() {
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [agencyName, setAgencyName] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/auth/status")
      .then((r) => r.json())
      .then((d) => {
        if (d.needsSetup) {
          setNeedsSetup(true);
          setMode("register");
        }
        setChecking(false);
      })
      .catch(() => setChecking(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint =
        mode === "login" ? "/api/auth/login" : "/api/auth/register";
      const payload =
        mode === "login"
          ? { email, password }
          : {
              name,
              email,
              password,
              agencyName: agencyName.trim() || undefined,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        setLoading(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Unable to connect. Please try again.");
      setLoading(false);
    }
  }

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#141416] text-xs text-[#98989d]">
        Loading...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[#141416] px-4 select-none text-[#f5f5f7]">
      <div className="w-full max-w-[360px]">
        <div className="text-center mb-6">
          <div className="mx-auto mb-3 h-11 w-11 rounded-[12px] bg-[#007aff] text-white flex items-center justify-center text-base font-semibold tracking-tight shadow-xs">
            A
          </div>
          <h1 className="text-[19px] font-semibold tracking-[-0.02em]">
            {needsSetup
              ? "Set up your agency"
              : mode === "login"
              ? "Sign in"
              : "Create account"}
          </h1>
          <p className="text-[13px] text-[#98989d] mt-1">
            {needsSetup
              ? "Create your account once — stays signed in on Mac & iPhone."
              : mode === "login"
              ? "Sign in once to sync your workspace."
              : "Create a new team account."}
          </p>
        </div>

        <div className="rounded-[14px] border border-white/[0.09] bg-[#1e1e20] p-6 shadow-xl">
          {error && (
            <div className="mb-4 rounded-[8px] bg-red-500/10 border border-red-500/20 px-3 py-2 text-[12px] text-red-400">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "register" && needsSetup && (
              <div>
                <label className="block text-[12px] font-medium text-[#98989d] mb-1">
                  Agency Name
                </label>
                <input
                  required
                  value={agencyName}
                  onChange={(e) => setAgencyName(e.target.value)}
                  placeholder="My Agency"
                  className="mac-input w-full"
                />
              </div>
            )}

            {mode === "register" && (
              <div>
                <label className="block text-[12px] font-medium text-[#98989d] mb-1">
                  Full Name
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="mac-input w-full"
                />
              </div>
            )}

            <div>
              <label className="block text-[12px] font-medium text-[#98989d] mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@domain.com"
                className="mac-input w-full"
              />
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#98989d] mb-1">
                Password
              </label>
              <input
                type="password"
                required
                minLength={mode === "register" ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "At least 8 characters" : "••••••••"}
                className="mac-input w-full"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="mac-btn-primary w-full h-9 mt-1"
            >
              {loading
                ? "Please wait..."
                : needsSetup
                ? "Create Workspace"
                : mode === "login"
                ? "Sign In"
                : "Create Account"}
            </button>
          </form>

          {!needsSetup && (
            <div className="mt-4 pt-3.5 border-t border-white/[0.08] flex items-center justify-between text-[12px]">
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login");
                  setError("");
                }}
                className="text-[#98989d] hover:text-white"
              >
                {mode === "login" ? "Create account" : "Back to sign in"}
              </button>
              <Link
                href="/book"
                className="text-[#0a84ff] hover:underline"
              >
                Booking Page
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
