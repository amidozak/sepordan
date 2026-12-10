import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

const dataDir = path.dirname(config.dbPath);
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

export const db = new Database(config.dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

function ensureBaseSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS person (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      phone TEXT
    );

    CREATE TABLE IF NOT EXISTS farm (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS role (
      id TEXT PRIMARY KEY,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      name_fa TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 0,
      UNIQUE(farm_id, key)
    );

    CREATE TABLE IF NOT EXISTS role_permission (
      role_id TEXT NOT NULL REFERENCES role(id) ON DELETE CASCADE,
      permission TEXT NOT NULL,
      PRIMARY KEY (role_id, permission)
    );

    CREATE TABLE IF NOT EXISTS membership (
      id TEXT PRIMARY KEY,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      person_id TEXT NOT NULL REFERENCES person(id),
      role_id TEXT NOT NULL REFERENCES role(id),
      UNIQUE(farm_id, person_id)
    );

    CREATE TABLE IF NOT EXISTS share_terms (
      id TEXT PRIMARY KEY,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      party_a_id TEXT NOT NULL REFERENCES person(id),
      party_b_id TEXT REFERENCES person(id),
      revenue_a INTEGER NOT NULL,
      revenue_b INTEGER NOT NULL,
      cost_a INTEGER NOT NULL,
      cost_b INTEGER NOT NULL,
      effective_from TEXT NOT NULL,
      note TEXT,
      UNIQUE(farm_id)
    );

    CREATE TABLE IF NOT EXISTS work (
      id TEXT PRIMARY KEY,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      original_instruction TEXT,
      place_text TEXT,
      due_date TEXT,
      status TEXT NOT NULL,
      created_by TEXT NOT NULL REFERENCES person(id),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS work_requirement (
      id TEXT PRIMARY KEY,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      dependent_work_id TEXT NOT NULL REFERENCES work(id) ON DELETE CASCADE,
      required_work_id TEXT NOT NULL REFERENCES work(id) ON DELETE CASCADE,
      required_event TEXT NOT NULL,
      UNIQUE(dependent_work_id, required_work_id, required_event)
    );

    CREATE TABLE IF NOT EXISTS assignment (
      id TEXT PRIMARY KEY,
      work_id TEXT NOT NULL REFERENCES work(id) ON DELETE CASCADE,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      assignee_id TEXT NOT NULL REFERENCES person(id),
      role_kind TEXT NOT NULL,
      status TEXT NOT NULL,
      access_token TEXT UNIQUE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS work_report (
      id TEXT PRIMARY KEY,
      assignment_id TEXT NOT NULL REFERENCES assignment(id) ON DELETE CASCADE,
      work_id TEXT NOT NULL REFERENCES work(id) ON DELETE CASCADE,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      reporter_id TEXT NOT NULL REFERENCES person(id),
      outcome TEXT NOT NULL,
      note TEXT,
      hours REAL,
      client_event_id TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(farm_id, client_event_id)
    );

    CREATE TABLE IF NOT EXISTS review_decision (
      id TEXT PRIMARY KEY,
      assignment_id TEXT NOT NULL REFERENCES assignment(id) ON DELETE CASCADE,
      work_id TEXT NOT NULL REFERENCES work(id) ON DELETE CASCADE,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      reviewer_id TEXT NOT NULL REFERENCES person(id),
      decision TEXT NOT NULL,
      note TEXT,
      client_event_id TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(farm_id, client_event_id)
    );

    CREATE TABLE IF NOT EXISTS hours_decision (
      id TEXT PRIMARY KEY,
      work_report_id TEXT NOT NULL REFERENCES work_report(id) ON DELETE CASCADE,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      approver_id TEXT NOT NULL REFERENCES person(id),
      decision TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS material_lot (
      id TEXT PRIMARY KEY,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      unit TEXT NOT NULL,
      planned_qty REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      place_text TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS material_movement (
      id TEXT PRIMARY KEY,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      lot_id TEXT NOT NULL REFERENCES material_lot(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      qty REAL NOT NULL,
      from_place TEXT,
      to_place TEXT,
      custodian_id TEXT REFERENCES person(id),
      note TEXT,
      client_event_id TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(farm_id, client_event_id)
    );

    CREATE TABLE IF NOT EXISTS notice (
      id TEXT PRIMARY KEY,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      dedupe_key TEXT NOT NULL,
      channel TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(farm_id, dedupe_key)
    );

    CREATE TABLE IF NOT EXISTS ai_permission (
      farm_id TEXT PRIMARY KEY REFERENCES farm(id) ON DELETE CASCADE,
      level TEXT NOT NULL,
      external_requires_approval INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS invitation (
      id TEXT PRIMARY KEY,
      farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
      token TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      phone TEXT,
      role_id TEXT NOT NULL REFERENCES role(id),
      status TEXT NOT NULL,
      invited_by TEXT NOT NULL REFERENCES person(id),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      accepted_at TEXT,
      accepted_person_id TEXT REFERENCES person(id)
    );

    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
}

function columnExists(table: string, column: string) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{
    name: string;
  }>;
  return cols.some((c) => c.name === column);
}

const migrations: Array<{ version: number; name: string; up: () => void }> = [
  {
    version: 1,
    name: "sessions_and_token_expiry",
    up() {
      db.exec(`
        CREATE TABLE IF NOT EXISTS session (
          id TEXT PRIMARY KEY,
          person_id TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
          created_at TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          last_seen_at TEXT NOT NULL
        );
      `);
      if (!columnExists("assignment", "expires_at")) {
        db.exec(`ALTER TABLE assignment ADD COLUMN expires_at TEXT`);
      }
      if (!columnExists("assignment", "revoked_at")) {
        db.exec(`ALTER TABLE assignment ADD COLUMN revoked_at TEXT`);
      }
      db.exec(`
        CREATE INDEX IF NOT EXISTS idx_session_person ON session(person_id);
        CREATE INDEX IF NOT EXISTS idx_session_expires ON session(expires_at);
        CREATE INDEX IF NOT EXISTS idx_membership_person ON membership(person_id);
        CREATE INDEX IF NOT EXISTS idx_work_farm_created ON work(farm_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_assignment_work ON assignment(work_id);
        CREATE INDEX IF NOT EXISTS idx_assignment_assignee ON assignment(assignee_id);
        CREATE INDEX IF NOT EXISTS idx_assignment_token ON assignment(access_token);
        CREATE INDEX IF NOT EXISTS idx_invitation_farm ON invitation(farm_id, status);
        CREATE INDEX IF NOT EXISTS idx_person_phone ON person(phone);
      `);
      db.prepare(
        `UPDATE assignment SET expires_at = datetime(created_at, '+90 days')
         WHERE expires_at IS NULL AND access_token IS NOT NULL`,
      ).run();
    },
  },
  {
    version: 2,
    name: "farm_status_stages",
    up() {
      db.exec(`
        CREATE TABLE IF NOT EXISTS farm_status (
          id TEXT PRIMARY KEY,
          farm_id TEXT NOT NULL REFERENCES farm(id) ON DELETE CASCADE,
          key TEXT,
          title TEXT NOT NULL,
          sort_order INTEGER NOT NULL DEFAULT 0,
          state TEXT NOT NULL DEFAULT 'not_started',
          progress_pct INTEGER NOT NULL DEFAULT 0,
          note TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_farm_status_farm
          ON farm_status(farm_id, sort_order);
      `);
      if (!columnExists("work", "farm_status_id")) {
        db.exec(`ALTER TABLE work ADD COLUMN farm_status_id TEXT`);
      }
    },
  },
];

export function migrate() {
  ensureBaseSchema();
  const applied = new Set(
    (
      db.prepare(`SELECT version FROM schema_migrations`).all() as Array<{
        version: number;
      }>
    ).map((r) => r.version),
  );
  const apply = db.prepare(
    `INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)`,
  );
  for (const m of migrations) {
    if (applied.has(m.version)) continue;
    const tx = db.transaction(() => {
      m.up();
      apply.run(m.version, new Date().toISOString());
    });
    tx();
    console.log(`Applied migration ${m.version}: ${m.name}`);
  }
}

export const PERMISSIONS = [
  "farm.manage",
  "roles.manage",
  "people.manage",
  "work.assign",
  "work.report",
  "work.review",
  "hours.approve",
  "materials.move",
  "board.read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<Permission, string> = {
  "farm.manage": "مدیریت مزرعه و سهم",
  "roles.manage": "ساخت و ویرایش نقش‌ها",
  "people.manage": "افزودن افراد و نقش‌شان",
  "work.assign": "سپردن کار",
  "work.report": "گزارش کار",
  "work.review": "بازدید و تأیید نتیجه",
  "hours.approve": "تأیید ساعت",
  "materials.move": "جابه‌جایی مواد",
  "board.read": "دیدن تابلو",
};

export const DEFAULT_ROLES: {
  key: string;
  name_fa: string;
  permissions: Permission[];
}[] = [
  {
    key: "owner",
    name_fa: "مالک",
    permissions: ["farm.manage", "board.read", "work.assign", "hours.approve", "materials.move"],
  },
  {
    key: "admin",
    name_fa: "ادمین",
    permissions: [
      "roles.manage",
      "people.manage",
      "work.assign",
      "work.review",
      "hours.approve",
      "materials.move",
      "board.read",
    ],
  },
  {
    key: "manager",
    name_fa: "مدیر",
    permissions: [
      "people.manage",
      "work.assign",
      "work.report",
      "work.review",
      "hours.approve",
      "materials.move",
      "board.read",
    ],
  },
  {
    key: "worker",
    name_fa: "کارگر",
    permissions: ["work.report", "board.read"],
  },
  {
    key: "reviewer",
    name_fa: "بازدیدکننده",
    permissions: ["work.review", "board.read"],
  },
  {
    key: "hours_approver",
    name_fa: "تأییدکننده ساعت",
    permissions: ["hours.approve", "board.read"],
  },
  {
    key: "viewer",
    name_fa: "ناظر",
    permissions: ["board.read"],
  },
];

export const FARM_TYPES = [
  "orchard",
  "rice",
  "wheat",
  "vegetable",
  "greenhouse",
  "mixed",
] as const;

export type FarmType = (typeof FARM_TYPES)[number];

export const REQUIRED_EVENTS = [
  "report_completed",
  "arrived",
  "delivered",
  "approved",
  "accepted",
  "window_opened",
] as const;

export const WORK_STATUSES = [
  "open",
  "assigned",
  "partial",
  "completed",
  "declined",
  "approved",
  "returned",
  "cancelled",
] as const;
