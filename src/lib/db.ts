import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import crypto from "crypto";

declare global {
  var __agencyDb: Database.Database | undefined;
}

function getDbPath(): string {
  if (process.env.DATABASE_PATH) {
    return process.env.DATABASE_PATH;
  }
  return path.join(process.cwd(), "data", "agency.db");
}

export function getDb(): Database.Database {
  if (globalThis.__agencyDb) {
    return globalThis.__agencyDb;
  }

  const dbPath = getDbPath();
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  initSchema(db);
  ensureSystemDefaults(db);

  if (process.env.DATABASE_PATH !== ":memory:") {
    globalThis.__agencyDb = db;
  }
  return db;
}

export function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('Owner', 'Administrator', 'Sales', 'Developer')) DEFAULT 'Sales',
      avatar_url TEXT,
      timezone TEXT NOT NULL DEFAULT 'America/New_York',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS team_members (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL CHECK (role IN ('Owner', 'Administrator', 'Sales', 'Developer')),
      job_title TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(team_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS agency_settings (
      id TEXT PRIMARY KEY,
      agency_name TEXT NOT NULL DEFAULT 'My Agency',
      logo_url TEXT,
      primary_color TEXT NOT NULL DEFAULT '#1D1D1F',
      accent_color TEXT NOT NULL DEFAULT '#0071E3',
      contact_email TEXT NOT NULL DEFAULT '',
      contact_phone TEXT,
      website_url TEXT,
      timezone TEXT NOT NULL DEFAULT 'America/New_York',
      slot_interval_minutes INTEGER NOT NULL DEFAULT 30,
      min_notice_hours INTEGER NOT NULL DEFAULT 2,
      max_days_advance INTEGER NOT NULL DEFAULT 60,
      default_meeting_duration INTEGER NOT NULL DEFAULT 30,
      booking_page_headline TEXT NOT NULL DEFAULT 'Schedule a Call',
      booking_page_description TEXT NOT NULL DEFAULT 'Choose a meeting type and pick a time that works for you.',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS meeting_types (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT,
      duration_minutes INTEGER NOT NULL DEFAULT 30,
      buffer_before_minutes INTEGER NOT NULL DEFAULT 0,
      buffer_after_minutes INTEGER NOT NULL DEFAULT 10,
      location_type TEXT NOT NULL CHECK (location_type IN ('google_meet', 'zoom', 'phone', 'custom')) DEFAULT 'google_meet',
      location_value TEXT,
      color TEXT NOT NULL DEFAULT '#0071E3',
      is_active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS availability (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
      is_enabled INTEGER NOT NULL DEFAULT 1,
      start_time TEXT NOT NULL DEFAULT '09:00',
      end_time TEXT NOT NULL DEFAULT '17:00'
    );

    CREATE TABLE IF NOT EXISTS availability_exceptions (
      id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      is_available INTEGER NOT NULL DEFAULT 0,
      start_time TEXT,
      end_time TEXT,
      reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS booking_questions (
      id TEXT PRIMARY KEY,
      meeting_type_id TEXT REFERENCES meeting_types(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      field_key TEXT NOT NULL,
      field_type TEXT NOT NULL CHECK (field_type IN ('text', 'textarea', 'select', 'url', 'tel', 'email')) DEFAULT 'text',
      options_json TEXT,
      is_required INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS leads (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      company TEXT,
      website TEXT,
      industry TEXT,
      source TEXT DEFAULT 'Website Booking',
      estimated_budget REAL,
      project_type TEXT,
      project_requirements TEXT,
      preferred_communication TEXT DEFAULT 'Email',
      stage TEXT NOT NULL CHECK (stage IN ('New Lead', 'Contacted', 'Meeting Scheduled', 'Meeting Completed', 'Proposal Sent', 'Negotiation', 'Won', 'Lost')) DEFAULT 'New Lead',
      tags_json TEXT NOT NULL DEFAULT '[]',
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      last_contact_at TEXT,
      next_follow_up_at TEXT,
      custom_fields_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS clients (
      id TEXT PRIMARY KEY,
      lead_id TEXT REFERENCES leads(id) ON DELETE SET NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT,
      company TEXT,
      website TEXT,
      industry TEXT,
      contract_value REAL NOT NULL DEFAULT 0,
      payment_status TEXT NOT NULL CHECK (payment_status IN ('Pending', 'Deposit Paid', 'Invoiced', 'Paid', 'Overdue')) DEFAULT 'Pending',
      notes TEXT,
      converted_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT,
      status TEXT NOT NULL CHECK (status IN ('Discovery', 'Planning', 'Design', 'Development', 'Testing', 'Review', 'Delivered', 'Maintenance')) DEFAULT 'Discovery',
      budget REAL,
      start_date TEXT,
      target_end_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS meetings (
      id TEXT PRIMARY KEY,
      meeting_type_id TEXT REFERENCES meeting_types(id) ON DELETE SET NULL,
      lead_id TEXT REFERENCES leads(id) ON DELETE SET NULL,
      client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      client_name TEXT NOT NULL,
      client_email TEXT NOT NULL,
      client_phone TEXT,
      company TEXT,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      timezone TEXT NOT NULL DEFAULT 'America/New_York',
      status TEXT NOT NULL CHECK (status IN ('scheduled', 'completed', 'canceled', 'rescheduled', 'no_show')) DEFAULT 'scheduled',
      location_type TEXT NOT NULL DEFAULT 'google_meet',
      location_value TEXT,
      project_summary TEXT,
      internal_notes TEXT,
      outcome TEXT,
      manage_token TEXT NOT NULL UNIQUE,
      google_event_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS booking_answers (
      id TEXT PRIMARY KEY,
      meeting_id TEXT NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
      question_id TEXT REFERENCES booking_questions(id) ON DELETE SET NULL,
      question_label TEXT NOT NULL,
      answer_text TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      due_date TEXT,
      priority TEXT NOT NULL CHECK (priority IN ('Low', 'Medium', 'High', 'Urgent')) DEFAULT 'Medium',
      status TEXT NOT NULL CHECK (status IN ('Todo', 'In Progress', 'Done')) DEFAULT 'Todo',
      assigned_to TEXT REFERENCES users(id) ON DELETE SET NULL,
      lead_id TEXT REFERENCES leads(id) ON DELETE CASCADE,
      client_id TEXT REFERENCES clients(id) ON DELETE CASCADE,
      meeting_id TEXT REFERENCES meetings(id) ON DELETE SET NULL,
      category TEXT DEFAULT 'General',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS notes (
      id TEXT PRIMARY KEY,
      lead_id TEXT REFERENCES leads(id) ON DELETE CASCADE,
      client_id TEXT REFERENCES clients(id) ON DELETE CASCADE,
      meeting_id TEXT REFERENCES meetings(id) ON DELETE CASCADE,
      author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activities (
      id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      summary TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS email_notifications (
      id TEXT PRIMARY KEY,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      template_name TEXT NOT NULL,
      status TEXT NOT NULL,
      provider_id TEXT,
      error_message TEXT,
      meeting_id TEXT REFERENCES meetings(id) ON DELETE SET NULL,
      lead_id TEXT REFERENCES leads(id) ON DELETE SET NULL,
      sent_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS integrations (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      is_connected INTEGER NOT NULL DEFAULT 0,
      access_token TEXT,
      refresh_token TEXT,
      token_expires_at TEXT,
      external_email TEXT,
      config_json TEXT NOT NULL DEFAULT '{}',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payment_links (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'USD',
      billing_type TEXT NOT NULL CHECK (billing_type IN ('one_time', 'subscription')) DEFAULT 'one_time',
      billing_interval TEXT,
      stripe_product_id TEXT NOT NULL,
      stripe_price_id TEXT NOT NULL,
      stripe_payment_link_id TEXT NOT NULL,
      url TEXT NOT NULL,
      client_id TEXT REFERENCES clients(id) ON DELETE SET NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(email);
    CREATE INDEX IF NOT EXISTS idx_leads_stage ON leads(stage);
    CREATE INDEX IF NOT EXISTS idx_meetings_start_time ON meetings(start_time);
    CREATE INDEX IF NOT EXISTS idx_meetings_status ON meetings(status);
    CREATE INDEX IF NOT EXISTS idx_meetings_manage_token ON meetings(manage_token);
    CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
    CREATE INDEX IF NOT EXISTS idx_activities_entity ON activities(entity_type, entity_id);
  `);
}

/**
 * Only initializes essential configuration rows (settings, standard Mon-Fri working hours,
 * and a default Discovery Call meeting type). Zero fake leads, clients, meetings, or users.
 */
function ensureSystemDefaults(db: Database.Database) {
  const settingsCount = (
    db.prepare("SELECT COUNT(*) as c FROM agency_settings").get() as { c: number }
  ).c;

  if (settingsCount === 0) {
    db.prepare(`
      INSERT INTO agency_settings (
        id, agency_name, primary_color, accent_color, contact_email,
        timezone, slot_interval_minutes, min_notice_hours, max_days_advance,
        default_meeting_duration, booking_page_headline, booking_page_description
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      "My Agency",
      "#1D1D1F",
      "#0071E3",
      "",
      "America/New_York",
      30,
      2,
      60,
      30,
      "Schedule a Call",
      "Select a meeting type and pick a time that works best for you."
    );
  }

  const availCount = (
    db.prepare("SELECT COUNT(*) as c FROM availability WHERE user_id IS NULL").get() as {
      c: number;
    }
  ).c;

  if (availCount === 0) {
    const insertAvail = db.prepare(`
      INSERT INTO availability (id, user_id, day_of_week, is_enabled, start_time, end_time)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (let d = 0; d <= 6; d++) {
      insertAvail.run(crypto.randomUUID(), null, d, d >= 1 && d <= 5 ? 1 : 0, "09:00", "17:00");
    }
  }

  const mtCount = (
    db.prepare("SELECT COUNT(*) as c FROM meeting_types").get() as { c: number }
  ).c;

  if (mtCount === 0) {
    db.prepare(`
      INSERT INTO meeting_types (
        id, slug, name, description, duration_minutes, buffer_before_minutes,
        buffer_after_minutes, location_type, location_value, color, is_active, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)
    `).run(
      crypto.randomUUID(),
      "discovery-call",
      "Discovery Call",
      "30-minute introductory call to discuss your project scope and goals.",
      30,
      0,
      10,
      "google_meet",
      "",
      "#0071E3"
    );
  }
}
