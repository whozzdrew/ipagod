import crypto from "crypto";
import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  getGoogleAuthUrl,
  isGoogleCalendarConfigured,
} from "@/lib/google-calendar";

export async function GET() {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  if (!isGoogleCalendarConfigured()) {
    return NextResponse.json(
      {
        error:
          "Google Calendar OAuth is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local.",
      },
      { status: 400 }
    );
  }

  const state = `${auth.user.id}:${crypto.randomBytes(12).toString("hex")}`;
  const url = getGoogleAuthUrl(state);
  return NextResponse.redirect(url);
}
