import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, "..", "data");
const dbPath = path.join(dataDir, "sepordan.sqlite");

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

export function migrate() {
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
  `);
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

export const DEFAULT_ROLES: {
  key: string;
  name_fa: string;
  permissions: Permission[];
}[] = [
  {
    key: "owner",
    name_fa: "مالک",
    permissions: [...PERMISSIONS],
  },
  {
    key: "manager",
    name_fa: "مدیر",
    permissions: [
      "roles.manage",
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
  "vegetable",
  "greenhouse",
  "mixed",
] as const;

export type FarmType = (typeof FARM_TYPES)[number];
