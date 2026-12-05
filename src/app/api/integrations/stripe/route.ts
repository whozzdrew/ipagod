import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  disconnectStripe,
  fetchStripeRevenueSnapshot,
  validateAndConnectStripeKey,
} from "@/lib/stripe";

export async function GET() {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const snapshot = await fetchStripeRevenueSnapshot();
  return NextResponse.json(snapshot);
}

export async function POST(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const apiKey = typeof body?.apiKey === "string" ? body.apiKey : "";
    if (!apiKey.trim()) {
      return NextResponse.json(
        { error: "Stripe Secret Key or Restricted Key is required" },
        { status: 400 }
      );
    }

    const account = await validateAndConnectStripeKey(apiKey);
    const snapshot = await fetchStripeRevenueSnapshot();
    return NextResponse.json({ account, snapshot });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to connect Stripe" },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  disconnectStripe();
  return NextResponse.json({ ok: true });
}
