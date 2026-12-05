import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

function csvEscape(val: unknown): string {
  const s = val === null || val === undefined ? "" : String(val);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function GET() {
  const auth = await requireAuth();
  if ("error" in auth) return auth.error;

  const db = getDb();
  const leads = db
    .prepare("SELECT * FROM leads ORDER BY created_at DESC")
    .all() as Array<Record<string, unknown>>;

  const headers = [
    "id",
    "full_name",
    "email",
    "phone",
    "company",
    "website",
    "industry",
    "source",
    "estimated_budget",
    "project_type",
    "stage",
    "created_at",
  ];

  const rows = [
    headers.join(","),
    ...leads.map((l) => headers.map((h) => csvEscape(l[h])).join(",")),
  ];

  return new NextResponse(rows.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="leads-export.csv"',
    },
  });
}
