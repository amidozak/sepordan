import { nanoid } from "nanoid";
import { DEFAULT_ROLES, db, type FarmType, type Permission } from "./db.js";
import { STATUS_PRESETS } from "./statusPresets.js";

export function seedStatusesForFarm(farmId: string, farmType: FarmType) {
  const presets = STATUS_PRESETS[farmType] || STATUS_PRESETS.mixed;
  const now = new Date().toISOString();
  const insert = db.prepare(
    `INSERT INTO farm_status (
      id, farm_id, key, title, sort_order, state, progress_pct, note, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'not_started', 0, NULL, ?, ?)`,
  );
  presets.forEach((p, i) => {
    insert.run(nanoid(), farmId, p.key, p.title, i, now, now);
  });
}

/** Prefill crop + water/care statuses if the farm has none yet. */
export function ensureFarmStatuses(farmId: string) {
  const farm = db
    .prepare(`SELECT type FROM farm WHERE id = ?`)
    .get(farmId) as { type: FarmType } | undefined;
  if (!farm) return;
  const row = db
    .prepare(`SELECT COUNT(*) as c FROM farm_status WHERE farm_id = ?`)
    .get(farmId) as { c: number };
  if (row.c > 0) return;
  const tx = db.transaction(() => seedStatusesForFarm(farmId, farm.type));
  tx();
}

export function seedRolesForFarm(farmId: string) {
  const insertRole = db.prepare(
    `INSERT INTO role (id, farm_id, key, name_fa, is_system) VALUES (?, ?, ?, ?, 1)`,
  );
  const insertPerm = db.prepare(
    `INSERT INTO role_permission (role_id, permission) VALUES (?, ?)`,
  );

  const roleIds: Record<string, string> = {};
  for (const role of DEFAULT_ROLES) {
    const id = nanoid();
    roleIds[role.key] = id;
    insertRole.run(id, farmId, role.key, role.name_fa);
    for (const permission of role.permissions) {
      insertPerm.run(id, permission);
    }
  }
  return roleIds;
}

export function createFarm(input: {
  name: string;
  type: FarmType;
  ownerId: string;
  managerId?: string | null;
  adminId?: string | null;
  revenueA?: number;
  revenueB?: number;
  costA?: number;
  costB?: number;
  shareNote?: string | null;
}) {
  const farmId = nanoid();
  const now = new Date().toISOString();
  const name = input.name.trim();
  if (!name) throw Object.assign(new Error("name required"), { status: 400 });

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO farm (id, name, type, created_at) VALUES (?, ?, ?, ?)`,
    ).run(farmId, name, input.type, now);

    const roleIds = seedRolesForFarm(farmId);

    const upsertMembership = (
      personId: string,
      roleId: string,
    ) => {
      const existing = db
        .prepare(
          `SELECT id, role_id FROM membership WHERE farm_id = ? AND person_id = ?`,
        )
        .get(farmId, personId) as { id: string; role_id: string } | undefined;
      if (existing) {
        // Keep the first (usually owner). Extra titles are not duplicated.
        return existing.id;
      }
      const id = nanoid();
      db.prepare(
        `INSERT INTO membership (id, farm_id, person_id, role_id) VALUES (?, ?, ?, ?)`,
      ).run(id, farmId, personId, roleId);
      return id;
    };

    upsertMembership(input.ownerId, roleIds.owner);

    if (input.adminId && input.adminId !== input.ownerId) {
      upsertMembership(input.adminId, roleIds.admin);
    } else if (!input.adminId) {
      // Owner also gets admin access via a second logical grant:
      // give owner role the admin permissions already partially;
      // also attach admin role permissions onto owner role for demo simplicity
      // by ensuring owner can manage people if they have no separate admin.
      for (const permission of DEFAULT_ROLES.find((r) => r.key === "admin")!
        .permissions) {
        db.prepare(
          `INSERT OR IGNORE INTO role_permission (role_id, permission) VALUES (?, ?)`,
        ).run(roleIds.owner, permission);
      }
    }

    if (input.managerId && input.managerId !== input.ownerId) {
      upsertMembership(input.managerId, roleIds.manager);
    }

    if (input.managerId && input.managerId !== input.ownerId) {
      const revenueA = input.revenueA ?? 50;
      const revenueB = input.revenueB ?? 100 - revenueA;
      const costA = input.costA ?? revenueA;
      const costB = input.costB ?? revenueB;
      db.prepare(
        `INSERT INTO share_terms (
          id, farm_id, party_a_id, party_b_id,
          revenue_a, revenue_b, cost_a, cost_b, effective_from, note
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        nanoid(),
        farmId,
        input.ownerId,
        input.managerId,
        revenueA,
        revenueB,
        costA,
        costB,
        now.slice(0, 10),
        input.shareNote ?? "نصف‌نصف",
      );
    }

    db.prepare(
      `INSERT INTO ai_permission (farm_id, level, external_requires_approval)
       VALUES (?, 'suggest', 1)`,
    ).run(farmId);

    seedStatusesForFarm(farmId, input.type);
  });

  tx();
  return farmId;
}

export function getMembership(farmId: string, personId: string) {
  return db
    .prepare(
      `SELECT m.*, r.key as role_key, r.name_fa as role_name_fa
       FROM membership m
       JOIN role r ON r.id = m.role_id
       WHERE m.farm_id = ? AND m.person_id = ?`,
    )
    .get(farmId, personId) as
    | {
        id: string;
        farm_id: string;
        person_id: string;
        role_id: string;
        role_key: string;
        role_name_fa: string;
      }
    | undefined;
}

export function personPermissions(farmId: string, personId: string) {
  return db
    .prepare(
      `SELECT DISTINCT rp.permission
       FROM membership m
       JOIN role_permission rp ON rp.role_id = m.role_id
       WHERE m.farm_id = ? AND m.person_id = ?`,
    )
    .all(farmId, personId)
    .map((r) => (r as { permission: Permission }).permission);
}

export function personHasPermission(
  farmId: string,
  personId: string,
  permission: string,
) {
  return personPermissions(farmId, personId).includes(permission as Permission);
}

export function eventSatisfied(
  workId: string,
  event: string,
): boolean {
  if (event === "report_completed") {
    const row = db
      .prepare(
        `SELECT 1 as ok FROM work_report WHERE work_id = ? AND outcome = 'done' LIMIT 1`,
      )
      .get(workId);
    return Boolean(row);
  }
  if (event === "approved") {
    const row = db
      .prepare(
        `SELECT 1 as ok FROM review_decision WHERE work_id = ? AND decision = 'approved' LIMIT 1`,
      )
      .get(workId);
    return Boolean(row);
  }
  if (event === "arrived") {
    const work = db.prepare(`SELECT place_text, farm_id FROM work WHERE id = ?`).get(workId) as
      | { place_text: string | null; farm_id: string }
      | undefined;
    if (!work) return false;
    const row = db
      .prepare(
        `SELECT 1 as ok FROM material_lot WHERE farm_id = ? AND status = 'arrived' LIMIT 1`,
      )
      .get(work.farm_id);
    return Boolean(row);
  }
  if (event === "delivered") {
    const row = db
      .prepare(
        `SELECT 1 as ok FROM material_movement WHERE kind = 'deliver' AND note LIKE ? LIMIT 1`,
      )
      .get(`%${workId}%`);
    // Also treat work completed as delivered for transport jobs
    return (
      Boolean(row) ||
      Boolean(
        db
          .prepare(
            `SELECT 1 as ok FROM work_report WHERE work_id = ? AND outcome = 'done' LIMIT 1`,
          )
          .get(workId),
      )
    );
  }
  if (event === "accepted") {
    const row = db
      .prepare(
        `SELECT 1 as ok FROM assignment WHERE work_id = ? AND status != 'open' LIMIT 1`,
      )
      .get(workId);
    return Boolean(row);
  }
  if (event === "window_opened") {
    const work = db.prepare(`SELECT due_date FROM work WHERE id = ?`).get(workId) as
      | { due_date: string | null }
      | undefined;
    if (!work?.due_date) return true;
    return new Date(work.due_date) <= new Date();
  }
  return false;
}

export function workReadiness(workId: string) {
  const reqs = db
    .prepare(
      `SELECT wr.*, w.title as required_title
       FROM work_requirement wr
       JOIN work w ON w.id = wr.required_work_id
       WHERE wr.dependent_work_id = ?`,
    )
    .all(workId) as Array<{
    id: string;
    required_work_id: string;
    required_event: string;
    required_title: string;
  }>;

  const blockedBy = reqs
    .filter((r) => !eventSatisfied(r.required_work_id, r.required_event))
    .map((r) => ({
      requiredWorkId: r.required_work_id,
      requiredTitle: r.required_title,
      requiredEvent: r.required_event,
    }));

  return {
    ready: blockedBy.length === 0,
    blockedBy,
  };
}

export function wouldCreateCycle(
  farmId: string,
  dependentId: string,
  requiredId: string,
) {
  if (dependentId === requiredId) return true;
  const edges = db
    .prepare(
      `SELECT dependent_work_id, required_work_id FROM work_requirement WHERE farm_id = ?`,
    )
    .all(farmId) as Array<{ dependent_work_id: string; required_work_id: string }>;

  const adj = new Map<string, string[]>();
  for (const e of edges) {
    const list = adj.get(e.required_work_id) || [];
    list.push(e.dependent_work_id);
    adj.set(e.required_work_id, list);
  }
  const list = adj.get(requiredId) || [];
  list.push(dependentId);
  adj.set(requiredId, list);

  const seen = new Set<string>();
  const stack = [dependentId];
  while (stack.length) {
    const node = stack.pop()!;
    if (node === requiredId) return true;
    if (seen.has(node)) continue;
    seen.add(node);
    for (const next of adj.get(node) || []) stack.push(next);
  }
  return false;
}
