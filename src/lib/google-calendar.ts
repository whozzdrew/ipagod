import crypto from "crypto";
import { getDb } from "./db";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3";

export function isGoogleCalendarConfigured(): boolean {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function getGoogleAuthUrl(state: string): string {
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/integrations/google/callback`;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope:
      "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/userinfo.email",
    access_type: "offline",
    prompt: "consent",
    state,
  });

  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function exchangeGoogleCode(code: string) {
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI ||
    `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/integrations/google/callback`;

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) {
    throw new Error(`Google token exchange failed: ${await res.text()}`);
  }
  return (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };
}

async function getValidAccessToken(): Promise<string | null> {
  if (!isGoogleCalendarConfigured()) return null;
  const db = getDb();
  const row = db
    .prepare(
      "SELECT * FROM integrations WHERE provider = 'google_calendar' AND is_connected = 1 LIMIT 1"
    )
    .get() as
    | {
        id: string;
        access_token: string | null;
        refresh_token: string | null;
        token_expires_at: string | null;
      }
    | undefined;

  if (!row || !row.access_token) return null;

  const expiresAt = row.token_expires_at ? new Date(row.token_expires_at).getTime() : 0;
  if (Date.now() < expiresAt - 60000) {
    return row.access_token;
  }

  if (!row.refresh_token) return null;

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      refresh_token: row.refresh_token,
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as { access_token: string; expires_in: number };
  const newExpires = new Date(Date.now() + data.expires_in * 1000).toISOString();

  db.prepare(
    "UPDATE integrations SET access_token = ?, token_expires_at = ?, updated_at = datetime('now') WHERE id = ?"
  ).run(data.access_token, newExpires, row.id);

  return data.access_token;
}

export async function getGoogleBusyIntervals(
  timeMin: string,
  timeMax: string
): Promise<Array<{ start: string; end: string }>> {
  const token = await getValidAccessToken();
  if (!token) return [];

  try {
    const res = await fetch(`${GOOGLE_CALENDAR_API}/freeBusy`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        timeMin,
        timeMax,
        items: [{ id: "primary" }],
      }),
    });
    if (!res.ok) return [];
    const data = await res.json();
    return data?.calendars?.primary?.busy || [];
  } catch {
    return [];
  }
}

export async function createGoogleCalendarEvent(params: {
  summary: string;
  description: string;
  location: string;
  startIso: string;
  endIso: string;
  attendeeEmail: string;
}): Promise<string | null> {
  const token = await getValidAccessToken();
  if (!token) return null;

  try {
    const res = await fetch(`${GOOGLE_CALENDAR_API}/calendars/primary/events`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: params.summary,
        description: params.description,
        location: params.location,
        start: { dateTime: params.startIso },
        end: { dateTime: params.endIso },
        attendees: [{ email: params.attendeeEmail }],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return data.id || null;
  } catch {
    return null;
  }
}

export async function updateGoogleCalendarEvent(
  eventId: string,
  params: { startIso: string; endIso: string; summary?: string }
): Promise<boolean> {
  const token = await getValidAccessToken();
  if (!token || !eventId) return false;

  try {
    const res = await fetch(
      `${GOOGLE_CALENDAR_API}/calendars/primary/events/${encodeURIComponent(eventId)}`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          ...(params.summary ? { summary: params.summary } : {}),
          start: { dateTime: params.startIso },
          end: { dateTime: params.endIso },
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function deleteGoogleCalendarEvent(eventId: string): Promise<boolean> {
  const token = await getValidAccessToken();
  if (!token || !eventId) return false;

  try {
    const res = await fetch(
      `${GOOGLE_CALENDAR_API}/calendars/primary/events/${encodeURIComponent(eventId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

export function saveGoogleIntegration(params: {
  userId: string;
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
  externalEmail: string;
}) {
  const db = getDb();
  const expiresAt = new Date(Date.now() + params.expiresIn * 1000).toISOString();
  const existing = db
    .prepare("SELECT id FROM integrations WHERE provider = 'google_calendar' LIMIT 1")
    .get() as { id: string } | undefined;

  if (existing) {
    db.prepare(
      `UPDATE integrations
       SET user_id = ?, is_connected = 1, access_token = ?, refresh_token = COALESCE(?, refresh_token),
           token_expires_at = ?, external_email = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(
      params.userId,
      params.accessToken,
      params.refreshToken || null,
      expiresAt,
      params.externalEmail,
      existing.id
    );
  } else {
    db.prepare(
      `INSERT INTO integrations (id, provider, user_id, is_connected, access_token, refresh_token, token_expires_at, external_email)
       VALUES (?, 'google_calendar', ?, 1, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      params.userId,
      params.accessToken,
      params.refreshToken || null,
      expiresAt,
      params.externalEmail
    );
  }
}
