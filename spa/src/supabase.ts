import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = "https://cgexoiknmboridqarpul.supabase.co";
export const SUPABASE_KEY =
  "sb_publishable_TdGksS_aZ2p4lBvP5va24Q_VBrfGZmT";

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    storageKey: "folio_auth_session",
  },
});

export const LEAD_STAGES = [
  "New Lead",
  "Contacted",
  "Meeting Scheduled",
  "Meeting Completed",
  "Proposal Sent",
  "Negotiation",
  "Won",
  "Lost",
] as const;

export const PROJECT_STATUSES = [
  "Discovery",
  "Planning",
  "Design",
  "Development",
  "Testing",
  "Review",
  "Delivered",
  "Maintenance",
] as const;

export const PAYMENT_STATUSES = [
  "Pending",
  "Deposit Paid",
  "Invoiced",
  "Paid",
  "Overdue",
] as const;

export const CURRENCIES = [
  { code: "USD", label: "USD — US Dollar" },
  { code: "MXN", label: "MXN — Mexican Peso" },
  { code: "EUR", label: "EUR — Euro" },
  { code: "GBP", label: "GBP — British Pound" },
  { code: "CAD", label: "CAD — Canadian Dollar" },
  { code: "AUD", label: "AUD — Australian Dollar" },
  { code: "BRL", label: "BRL — Brazilian Real" },
  { code: "COP", label: "COP — Colombian Peso" },
  { code: "ARS", label: "ARS — Argentine Peso" },
  { code: "CLP", label: "CLP — Chilean Peso" },
  { code: "CHF", label: "CHF — Swiss Franc" },
  { code: "JPY", label: "JPY — Japanese Yen" },
];

export async function sha256(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Direct Stripe REST API helpers (uses key stored in Supabase `integrations`)
const STRIPE_API = "https://api.stripe.com/v1";

export async function getStoredStripeKey(): Promise<{
  id?: string;
  key: string | null;
  accountName: string | null;
  currency: string;
}> {
  const { data } = await supabase
    .from("integrations")
    .select("*")
    .eq("provider", "stripe")
    .eq("is_connected", true)
    .limit(1)
    .maybeSingle();

  if (!data || !data.access_token) {
    return { key: null, accountName: null, currency: "USD" };
  }
  const cfg = (data.config_json || {}) as { accountName?: string; currency?: string };
  return {
    id: data.id,
    key: data.access_token,
    accountName: cfg.accountName || data.external_email || "Stripe",
    currency: cfg.currency || "USD",
  };
}

export async function connectStripeKey(apiKey: string) {
  const trimmed = apiKey.trim();
  if (!trimmed.startsWith("sk_") && !trimmed.startsWith("rk_")) {
    throw new Error("Stripe key must start with sk_ or rk_");
  }
  const res = await fetch(`${STRIPE_API}/account`, {
    headers: { Authorization: `Bearer ${trimmed}` },
  });
  const acc = await res.json();
  if (!res.ok) throw new Error(acc?.error?.message || "Invalid Stripe key");

  const accountName =
    acc.settings?.dashboard?.display_name ||
    acc.business_profile?.name ||
    acc.email ||
    acc.id;
  const currency = String(acc.default_currency || "usd").toUpperCase();

  const { data: existing } = await supabase
    .from("integrations")
    .select("id")
    .eq("provider", "stripe")
    .limit(1)
    .maybeSingle();

  if (existing) {
    await supabase
      .from("integrations")
      .update({
        is_connected: true,
        access_token: trimmed,
        external_email: acc.email || accountName,
        config_json: { accountName, currency, accountId: acc.id },
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id);
  } else {
    await supabase.from("integrations").insert({
      provider: "stripe",
      is_connected: true,
      access_token: trimmed,
      external_email: acc.email || accountName,
      config_json: { accountName, currency, accountId: acc.id },
    });
  }
  return { accountName, currency };
}

export async function disconnectStripeKey() {
  await supabase
    .from("integrations")
    .update({ is_connected: false, access_token: null, updated_at: new Date().toISOString() })
    .eq("provider", "stripe");
}

export interface CurrencyTotals {
  grossRevenue: number;
  availableBalance: number;
  pendingBalance: number;
}

async function fetchUsdRates(): Promise<Record<string, number>> {
  const fallback: Record<string, number> = {
    USD: 1,
    MXN: 20.0,
    EUR: 0.92,
    GBP: 0.79,
    CAD: 1.4,
    AUD: 1.54,
    BRL: 5.8,
    COP: 4300,
    ARS: 1000,
    CLP: 950,
    CHF: 0.88,
    JPY: 150,
  };
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD");
    if (!res.ok) return fallback;
    const data = await res.json();
    if (data?.rates && typeof data.rates.MXN === "number") {
      return { ...fallback, ...data.rates };
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export async function fetchStripeRevenue() {
  const stored = await getStoredStripeKey();
  const emptyTotals = { grossRevenue: 0, availableBalance: 0, pendingBalance: 0 };
  const emptyConverted: Record<"USD" | "MXN", CurrencyTotals> = {
    USD: { ...emptyTotals },
    MXN: { ...emptyTotals },
  };
  if (!stored.key) {
    return {
      connected: false,
      accountName: null,
      currency: "USD",
      usdToMxnRate: 20,
      converted: emptyConverted,
      recentCharges: [] as Array<{
        id: string;
        amount: number;
        currency: string;
        description: string | null;
        created: number;
        status: string;
      }>,
    };
  }
  try {
    const [balRes, chRes, rates] = await Promise.all([
      fetch(`${STRIPE_API}/balance`, {
        headers: { Authorization: `Bearer ${stored.key}` },
      }),
      fetch(`${STRIPE_API}/charges?limit=100`, {
        headers: { Authorization: `Bearer ${stored.key}` },
      }),
      fetchUsdRates(),
    ]);
    const mxnRate = rates.MXN || 20;

    if (!balRes.ok || !chRes.ok) {
      return {
        connected: true,
        accountName: stored.accountName,
        currency: stored.currency,
        usdToMxnRate: mxnRate,
        converted: emptyConverted,
        recentCharges: [],
      };
    }
    const bal = await balRes.json();
    const ch = await chRes.json();

    const toUsd = (amountMajor: number, curr: string) => {
      const code = curr.toUpperCase();
      const rate = rates[code];
      if (!rate || rate <= 0) return amountMajor;
      return amountMajor / rate;
    };

    const zeroDec = new Set(["JPY", "CLP", "KRW", "VND"]);
    const toMajor = (minor: number, curr: string) =>
      zeroDec.has(curr.toUpperCase()) ? minor : minor / 100;

    let availUsd = 0;
    for (const b of bal.available || []) {
      const c = String(b.currency || stored.currency).toUpperCase();
      availUsd += toUsd(toMajor(b.amount || 0, c), c);
    }

    let pendUsd = 0;
    for (const b of bal.pending || []) {
      const c = String(b.currency || stored.currency).toUpperCase();
      pendUsd += toUsd(toMajor(b.amount || 0, c), c);
    }

    const list = Array.isArray(ch.data) ? ch.data : [];
    let grossUsd = 0;
    for (const c of list) {
      if (c.status === "succeeded" && !c.refunded) {
        const code = String(c.currency || stored.currency).toUpperCase();
        const netMinor = (c.amount || 0) - (c.amount_refunded || 0);
        grossUsd += toUsd(toMajor(netMinor, code), code);
      }
    }

    const round2 = (n: number) => Math.round(n * 100) / 100;

    const converted: Record<"USD" | "MXN", CurrencyTotals> = {
      USD: {
        grossRevenue: round2(grossUsd),
        availableBalance: round2(availUsd),
        pendingBalance: round2(pendUsd),
      },
      MXN: {
        grossRevenue: round2(grossUsd * mxnRate),
        availableBalance: round2(availUsd * mxnRate),
        pendingBalance: round2(pendUsd * mxnRate),
      },
    };

    return {
      connected: true,
      accountName: stored.accountName,
      currency: stored.currency,
      usdToMxnRate: round2(mxnRate),
      converted,
      recentCharges: list.slice(0, 10).map((c: { id: string; amount: number; currency: string; description: string | null; receipt_email?: string | null; created: number; status: string }) => {
        const code = String(c.currency || stored.currency).toUpperCase();
        return {
          id: c.id,
          amount: toMajor(c.amount || 0, code),
          currency: code,
          description: c.description || c.receipt_email || c.id,
          created: c.created,
          status: c.status,
        };
      }),
    };
  } catch {
    return {
      connected: true,
      accountName: stored.accountName,
      currency: stored.currency,
      usdToMxnRate: 20,
      converted: emptyConverted,
      recentCharges: [],
    };
  }
}

export async function createStripePaymentLinkDirect(params: {
  title: string;
  description?: string;
  amount: number;
  currency: string;
  billingType: "one_time" | "subscription";
  billingInterval?: "month" | "year" | "week" | null;
}) {
  const stored = await getStoredStripeKey();
  if (!stored.key) throw new Error("Connect Stripe in Settings first.");

  const currUpper = params.currency.toUpperCase();
  const zeroDec = new Set(["JPY", "CLP", "KRW", "VND"]);
  const unitAmount = zeroDec.has(currUpper)
    ? Math.round(params.amount)
    : Math.round(params.amount * 100);

  const prodRes = await fetch(`${STRIPE_API}/products`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stored.key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      name: params.title.trim(),
      ...(params.description?.trim() ? { description: params.description.trim() } : {}),
    }),
  });
  const prod = await prodRes.json();
  if (!prodRes.ok) throw new Error(prod?.error?.message || "Product creation failed");

  const priceBody = new URLSearchParams({
    product: prod.id,
    unit_amount: String(unitAmount),
    currency: currUpper.toLowerCase(),
  });
  if (params.billingType === "subscription") {
    priceBody.set("recurring[interval]", params.billingInterval || "month");
  }
  const priceRes = await fetch(`${STRIPE_API}/prices`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stored.key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: priceBody,
  });
  const price = await priceRes.json();
  if (!priceRes.ok) throw new Error(price?.error?.message || "Price creation failed");

  const linkRes = await fetch(`${STRIPE_API}/payment_links`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${stored.key}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      "line_items[0][price]": price.id,
      "line_items[0][quantity]": "1",
    }),
  });
  const link = await linkRes.json();
  if (!linkRes.ok) throw new Error(link?.error?.message || "Payment link failed");

  await supabase.from("payment_links").insert({
    title: params.title.trim(),
    description: params.description?.trim() || null,
    amount: params.amount,
    currency: currUpper,
    billing_type: params.billingType,
    billing_interval: params.billingType === "subscription" ? params.billingInterval || "month" : null,
    stripe_product_id: prod.id,
    stripe_price_id: price.id,
    stripe_payment_link_id: link.id,
    url: link.url,
    is_active: true,
  });

  return link.url as string;
}

export async function toggleOrDeletePaymentLink(id: string, stripeId: string, action: "deactivate" | "activate" | "delete") {
  const stored = await getStoredStripeKey();
  if (stored.key) {
    await fetch(`${STRIPE_API}/payment_links/${encodeURIComponent(stripeId)}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stored.key}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ active: action === "activate" ? "true" : "false" }),
    }).catch(() => {});
  }
  if (action === "delete") {
    await supabase.from("payment_links").delete().eq("id", id);
  } else {
    await supabase
      .from("payment_links")
      .update({ is_active: action === "activate" })
      .eq("id", id);
  }
}
