import crypto from "crypto";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { LEAD_STAGES } from "@/lib/types";

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      result.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export async function POST(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator", "Sales"]);
  if ("error" in auth) return auth.error;

  const body = await req.json();
  const csvText = typeof body?.csv === "string" ? body.csv : "";
  if (!csvText.trim()) {
    return NextResponse.json({ error: "CSV content is required" }, { status: 400 });
  }

  const lines = csvText
    .split(/\r?\n/)
    .map((l: string) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return NextResponse.json(
      { error: "CSV must include a header row and at least one lead row" },
      { status: 400 }
    );
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const db = getDb();

  let imported = 0;
  let skippedDuplicates = 0;

  const checkDup = db.prepare("SELECT id FROM leads WHERE lower(email) = lower(?)");
  const insert = db.prepare(
    `INSERT INTO leads (
      id, full_name, email, phone, company, website, industry, source,
      estimated_budget, project_type, stage, assigned_to
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const tx = db.transaction(() => {
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      const row: Record<string, string> = {};
      headers.forEach((h, idx) => {
        row[h] = cols[idx] || "";
      });

      const email = (row.email || "").trim().toLowerCase();
      const name = (row.full_name || row.name || "").trim();
      if (!email || !name) continue;

      if (checkDup.get(email)) {
        skippedDuplicates++;
        continue;
      }

      const stage = LEAD_STAGES.includes(row.stage as (typeof LEAD_STAGES)[number])
        ? row.stage
        : "New Lead";
      const budget = row.estimated_budget
        ? Number(row.estimated_budget.replace(/[^0-9.]/g, "")) || null
        : null;

      insert.run(
        crypto.randomUUID(),
        name,
        email,
        row.phone || null,
        row.company || null,
        row.website || null,
        row.industry || null,
        row.source || "CSV Import",
        budget,
        row.project_type || null,
        stage,
        auth.user.id
      );
      imported++;
    }
  });

  tx();
  return NextResponse.json({ imported, skippedDuplicates });
}
