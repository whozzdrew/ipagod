import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "./db";
import { hashPassword, signSessionToken, verifySessionToken } from "./auth-crypto";
import type { SessionUser, UserRole } from "./types";

export const SESSION_COOKIE_NAME = "atelier_session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function getOrCreateLocalOwner(): SessionUser {
  const db = getDb();
  const existing = db
    .prepare(
      "SELECT id, email, name, role, timezone, avatar_url FROM users ORDER BY CASE WHEN role = 'Owner' THEN 0 ELSE 1 END, created_at ASC LIMIT 1"
    )
    .get() as SessionUser | undefined;

  if (existing) return existing;

  const id = crypto.randomUUID();
  const email = "owner@local.app";
  const name = "Owner";
  const tz = "America/New_York";

  db.prepare(
    `INSERT INTO users (id, email, password_hash, name, role, timezone)
     VALUES (?, ?, ?, ?, 'Owner', ?)`
  ).run(id, email, hashPassword(crypto.randomBytes(16).toString("hex")), name, tz);

  let team = db.prepare("SELECT id FROM teams LIMIT 1").get() as
    | { id: string }
    | undefined;
  if (!team) {
    const teamId = crypto.randomUUID();
    db.prepare("INSERT INTO teams (id, name, slug) VALUES (?, ?, ?)").run(
      teamId,
      "My Agency",
      `agency-${crypto.randomBytes(2).toString("hex")}`
    );
    team = { id: teamId };
  }

  db.prepare(
    `INSERT INTO team_members (id, team_id, user_id, role, job_title, is_active)
     VALUES (?, ?, ?, 'Owner', 'Founder', 1)`
  ).run(crypto.randomUUID(), team.id, id);

  return {
    id,
    email,
    name,
    role: "Owner",
    timezone: tz,
    avatar_url: null,
  };
}

export async function getSessionUser(): Promise<SessionUser> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (token) {
      const payload = verifySessionToken(token);
      if (payload) {
        const db = getDb();
        const user = db
          .prepare(
            "SELECT id, email, name, role, timezone, avatar_url FROM users WHERE id = ?"
          )
          .get(payload.userId) as SessionUser | undefined;
        if (user) return user;
      }
    }
  } catch {
    // Fallback to local owner when cookies() is unavailable
  }

  return getOrCreateLocalOwner();
}

export async function requireAuth(
  allowedRoles?: UserRole[]
): Promise<{ user: SessionUser } | { error: NextResponse }> {
  const user = await getSessionUser();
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
    secure: process.env.NODE_ENV === "production",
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
