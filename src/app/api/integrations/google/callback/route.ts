import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  exchangeGoogleCode,
  saveGoogleIntegration,
} from "@/lib/google-calendar";

export async function GET(req: Request) {
  const auth = await requireAuth(["Owner", "Administrator"]);
  if ("error" in auth) return auth.error;

  const { searchParams } = new URL(req.url);
  const code = searchParams.get("code");
  if (!code) {
    return NextResponse.redirect(new URL("/settings?google=error", req.url));
  }

  try {
    const tokens = await exchangeGoogleCode(code);
    const profileRes = await fetch(
      "https://www.googleapis.com/oauth2/v2/userinfo",
      { headers: { Authorization: `Bearer ${tokens.access_token}` } }
    );
    const profile = profileRes.ok ? await profileRes.json() : {};

    saveGoogleIntegration({
      userId: auth.user.id,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in,
      externalEmail: profile.email || auth.user.email,
    });

    return NextResponse.redirect(new URL("/settings?google=connected", req.url));
  } catch (err) {
    console.error("Google callback error:", err);
    return NextResponse.redirect(new URL("/settings?google=error", req.url));
  }
}
