import crypto from "crypto";
import { getDb } from "./db";

export function logActivity(params: {
  entityType: "lead" | "client" | "meeting" | "project" | "task" | "team" | "settings";
  entityId: string;
  actorId?: string | null;
  action: string;
  summary: string;
  metadata?: Record<string, unknown>;
}) {
  const db = getDb();
  db.prepare(
    `INSERT INTO activities (id, entity_type, entity_id, actor_id, action, summary, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    crypto.randomUUID(),
    params.entityType,
    params.entityId,
    params.actorId || null,
    params.action,
    params.summary,
    JSON.stringify(params.metadata || {})
  );
}
