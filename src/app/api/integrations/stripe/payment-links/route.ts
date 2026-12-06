import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import {
  createStripePaymentLink,
  getStripeApiKey,
  setStripePaymentLinkActive,
} from "@/lib/stripe";

export async function GET() {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const db = getDb();
  const links = db
    .prepare(
      `SELECT pl.*, c.company as client_company, c.full_name as client_name
       FROM payment_links pl
       LEFT JOIN clients c ON pl.client_id = c.id
       ORDER BY pl.created_at DESC`
    )
    .all();

  return NextResponse.json({
    connected: Boolean(getStripeApiKey()),
    links,
  });
}

const createSchema = z.object({
  title: z.string().min(2),
  description: z.string().optional().default(""),
  amount: z.number().min(0.5),
  currency: z.string().default("USD"),
  billingType: z.enum(["one_time", "subscription"]),
  billingInterval: z.enum(["month", "year", "week"]).nullable().optional(),
  clientId: z.string().nullable().optional(),
});

export async function POST(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales"]);
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    const parsed = createSchema.safeParse({
      ...body,
      amount: Number(body.amount),
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Title and valid amount (>= $0.50) are required" },
        { status: 400 }
      );
    }

    const link = await createStripePaymentLink(parsed.data);
    return NextResponse.json({ link }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create payment link" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales"]);
  if ("error" in auth) return auth.error;

  try {
    const body = await req.json();
    if (!body?.id || typeof body.is_active !== "boolean") {
      return NextResponse.json({ error: "id and is_active required" }, { status: 400 });
    }
    await setStripePaymentLinkActive(body.id, body.is_active);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Update failed" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales"]);
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  try {
    await setStripePaymentLinkActive(id, false).catch(() => {});
    const db = getDb();
    db.prepare("DELETE FROM payment_links WHERE id = ?").run(id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Delete failed" },
      { status: 400 }
    );
  }
}
