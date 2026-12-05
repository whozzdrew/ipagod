import crypto from "crypto";
import { getDb } from "./db";

const STRIPE_API_BASE = "https://api.stripe.com/v1";

export interface StripeChargeSummary {
  id: string;
  amount: number;
  currency: string;
  description: string | null;
  customerEmail: string | null;
  created: number;
  status: string;
}

export interface StripeRevenueSnapshot {
  connected: boolean;
  accountName: string | null;
  currency: string;
  availableBalance: number;
  pendingBalance: number;
  grossRevenue: number;
  recentCharges: StripeChargeSummary[];
  error?: string;
}

function getStoredStripeRow() {
  const db = getDb();
  return db
    .prepare(
      "SELECT id, is_connected, access_token, external_email, config_json FROM integrations WHERE provider = 'stripe' LIMIT 1"
    )
    .get() as
    | {
        id: string;
        is_connected: number;
        access_token: string | null;
        external_email: string | null;
        config_json: string;
      }
    | undefined;
}

export function getStripeApiKey(): string | null {
  const row = getStoredStripeRow();
  if (row?.is_connected && row.access_token) {
    return row.access_token;
  }
  return process.env.STRIPE_SECRET_KEY || null;
}

export async function validateAndConnectStripeKey(apiKey: string): Promise<{
  accountName: string;
  email: string | null;
  currency: string;
}> {
  const trimmed = apiKey.trim();
  if (!trimmed.startsWith("sk_") && !trimmed.startsWith("rk_")) {
    throw new Error("Stripe key must start with sk_ or rk_");
  }

  const res = await fetch(`${STRIPE_API_BASE}/account`, {
    headers: { Authorization: `Bearer ${trimmed}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data?.error?.message || "Invalid Stripe API key");
  }

  const accountName =
    data.settings?.dashboard?.display_name ||
    data.business_profile?.name ||
    data.email ||
    data.id;
  const currency = String(data.default_currency || "usd").toUpperCase();

  const db = getDb();
  const existing = getStoredStripeRow();
  const configJson = JSON.stringify({ accountName, currency, accountId: data.id });

  if (existing) {
    db.prepare(
      `UPDATE integrations
       SET is_connected = 1, access_token = ?, external_email = ?, config_json = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(trimmed, data.email || accountName, configJson, existing.id);
  } else {
    db.prepare(
      `INSERT INTO integrations (id, provider, is_connected, access_token, external_email, config_json)
       VALUES (?, 'stripe', 1, ?, ?, ?)`
    ).run(crypto.randomUUID(), trimmed, data.email || accountName, configJson);
  }

  return { accountName, email: data.email || null, currency };
}

export function disconnectStripe() {
  const db = getDb();
  db.prepare(
    `UPDATE integrations
     SET is_connected = 0, access_token = NULL, external_email = NULL, updated_at = datetime('now')
     WHERE provider = 'stripe'`
  ).run();
}

export async function createStripePaymentLink(params: {
  title: string;
  description?: string;
  amount: number;
  currency: string;
  billingType: "one_time" | "subscription";
  billingInterval?: "month" | "year" | "week" | null;
  clientId?: string | null;
}) {
  const apiKey = getStripeApiKey();
  if (!apiKey) {
    throw new Error("Stripe is not connected. Add your Stripe key in Settings first.");
  }

  const currencyUpper = params.currency.toUpperCase();
  const currencyLower = currencyUpper.toLowerCase();
  const zeroDecimal = new Set(["JPY", "CLP", "KRW", "VND"]);
  const unitAmount = zeroDecimal.has(currencyUpper)
    ? Math.round(params.amount)
    : Math.round(params.amount * 100);
  if (unitAmount < 50 && !zeroDecimal.has(currencyUpper)) {
    throw new Error("Amount must be at least 0.50");
  }
  if (unitAmount < 1) {
    throw new Error("Amount must be greater than 0");
  }

  // 1. Create Stripe Product
  const prodBody = new URLSearchParams({
    name: params.title.trim(),
    ...(params.description?.trim() ? { description: params.description.trim() } : {}),
  });
  const prodRes = await fetch(`${STRIPE_API_BASE}/products`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: prodBody,
  });
  const prodData = await prodRes.json();
  if (!prodRes.ok) {
    throw new Error(prodData?.error?.message || "Failed to create Stripe product");
  }

  // 2. Create Stripe Price (one-time or recurring subscription)
  const priceBody = new URLSearchParams({
    product: prodData.id,
    unit_amount: String(unitAmount),
    currency: currencyLower,
  });
  if (params.billingType === "subscription") {
    priceBody.set("recurring[interval]", params.billingInterval || "month");
  }
  const priceRes = await fetch(`${STRIPE_API_BASE}/prices`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: priceBody,
  });
  const priceData = await priceRes.json();
  if (!priceRes.ok) {
    throw new Error(priceData?.error?.message || "Failed to create Stripe price");
  }

  // 3. Create Stripe Payment Link
  const linkBody = new URLSearchParams({
    "line_items[0][price]": priceData.id,
    "line_items[0][quantity]": "1",
  });
  const linkRes = await fetch(`${STRIPE_API_BASE}/payment_links`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: linkBody,
  });
  const linkData = await linkRes.json();
  if (!linkRes.ok) {
    throw new Error(linkData?.error?.message || "Failed to create Stripe payment link");
  }

  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO payment_links (
      id, title, description, amount, currency, billing_type, billing_interval,
      stripe_product_id, stripe_price_id, stripe_payment_link_id, url, client_id, is_active
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
  ).run(
    id,
    params.title.trim(),
    params.description?.trim() || null,
    params.amount,
    params.currency.toUpperCase(),
    params.billingType,
    params.billingType === "subscription" ? params.billingInterval || "month" : null,
    prodData.id,
    priceData.id,
    linkData.id,
    linkData.url,
    params.clientId || null
  );

  return db.prepare("SELECT * FROM payment_links WHERE id = ?").get(id);
}

export async function setStripePaymentLinkActive(id: string, active: boolean) {
  const db = getDb();
  const row = db
    .prepare("SELECT stripe_payment_link_id FROM payment_links WHERE id = ?")
    .get(id) as { stripe_payment_link_id: string } | undefined;

  if (!row) throw new Error("Payment link not found");

  const apiKey = getStripeApiKey();
  if (apiKey) {
    await fetch(
      `${STRIPE_API_BASE}/payment_links/${encodeURIComponent(row.stripe_payment_link_id)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ active: active ? "true" : "false" }),
      }
    );
  }

  db.prepare("UPDATE payment_links SET is_active = ? WHERE id = ?").run(
    active ? 1 : 0,
    id
  );
}

export async function fetchStripeRevenueSnapshot(): Promise<StripeRevenueSnapshot> {

  const apiKey = getStripeApiKey();
  const row = getStoredStripeRow();
  let accountName: string | null = row?.external_email || null;
  let defaultCurrency = "USD";

  if (row?.config_json) {
    try {
      const cfg = JSON.parse(row.config_json);
      if (cfg.accountName) accountName = cfg.accountName;
      if (cfg.currency) defaultCurrency = cfg.currency;
    } catch {
      // ignore
    }
  }

  if (!apiKey) {
    return {
      connected: false,
      accountName: null,
      currency: "USD",
      availableBalance: 0,
      pendingBalance: 0,
      grossRevenue: 0,
      recentCharges: [],
    };
  }

  try {
    const [balRes, chargesRes] = await Promise.all([
      fetch(`${STRIPE_API_BASE}/balance`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      }),
      fetch(`${STRIPE_API_BASE}/charges?limit=50`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      }),
    ]);

    if (!balRes.ok || !chargesRes.ok) {
      const errBody = !balRes.ok ? await balRes.json() : await chargesRes.json();
      return {
        connected: true,
        accountName,
        currency: defaultCurrency,
        availableBalance: 0,
        pendingBalance: 0,
        grossRevenue: 0,
        recentCharges: [],
        error: errBody?.error?.message || "Failed to fetch Stripe data",
      };
    }

    const balData = await balRes.json();
    const chargesData = await chargesRes.json();

    const availableCents = (balData.available || []).reduce(
      (sum: number, b: { amount: number }) => sum + (b.amount || 0),
      0
    );
    const pendingCents = (balData.pending || []).reduce(
      (sum: number, b: { amount: number }) => sum + (b.amount || 0),
      0
    );

    const chargesList = Array.isArray(chargesData.data) ? chargesData.data : [];
    const succeededCharges = chargesList.filter(
      (c: { status: string; refunded: boolean }) => c.status === "succeeded" && !c.refunded
    );

    const grossCents = succeededCharges.reduce(
      (sum: number, c: { amount: number; amount_refunded?: number }) =>
        sum + ((c.amount || 0) - (c.amount_refunded || 0)),
      0
    );

    const recentCharges: StripeChargeSummary[] = chargesList.slice(0, 8).map(
      (c: {
        id: string;
        amount: number;
        currency: string;
        description: string | null;
        billing_details?: { email?: string | null };
        receipt_email?: string | null;
        created: number;
        status: string;
      }) => ({
        id: c.id,
        amount: (c.amount || 0) / 100,
        currency: String(c.currency || defaultCurrency).toUpperCase(),
        description: c.description || null,
        customerEmail: c.billing_details?.email || c.receipt_email || null,
        created: c.created,
        status: c.status,
      })
    );

    return {
      connected: true,
      accountName,
      currency: defaultCurrency,
      availableBalance: availableCents / 100,
      pendingBalance: pendingCents / 100,
      grossRevenue: grossCents / 100,
      recentCharges,
    };
  } catch (err) {
    return {
      connected: true,
      accountName,
      currency: defaultCurrency,
      availableBalance: 0,
      pendingBalance: 0,
      grossRevenue: 0,
      recentCharges: [],
      error: err instanceof Error ? err.message : "Network error connecting to Stripe",
    };
  }
}
