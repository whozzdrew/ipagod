import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "./db";
import { signSessionToken, verifySessionToken } from "./auth-crypto";
import type { SessionUser, UserRole } from "./types";

export const SESSION_COOKIE_NAME = "atelier_session";
// 365 days so login only appears once
const SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;

export async function getSessionUser(): Promise<SessionUser | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) return null;

    const payload = verifySessionToken(token);
    if (!payload) return null;

    const db = getDb();
    const user = db
      .prepare(
        "SELECT id, email, name, role, timezone, avatar_url FROM users WHERE id = ?"
      )
      .get(payload.userId) as SessionUser | undefined;

    return user || null;
  } catch {
    return null;
  }
}

export async function requireAuth(
  allowedRoles?: UserRole[]
): Promise<{ user: SessionUser } | { error: NextResponse }> {
  const user = await getSessionUser();
  if (!user) {
    return {
      error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      error: NextResponse.json(
        { error: "Forbidden: insufficient permissions" },
        { status: 403 }
      ),
    };
  }
  return { user };
}

export function createSessionCookieValue(userId: string): string {
  return signSessionToken({
    userId,
    exp: Date.now() + SESSION_TTL_MS,
  });
}

export function attachSessionCookie(res: NextResponse, userId: string) {
  const token = createSessionCookieValue(userId);
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.FORCE_SECURE_COOKIE === "true",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}
