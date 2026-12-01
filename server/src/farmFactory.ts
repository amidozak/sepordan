import { nanoid } from "nanoid";
import { DEFAULT_ROLES, db, type FarmType } from "./db.js";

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
  revenueA?: number;
  revenueB?: number;
  costA?: number;
  costB?: number;
  shareNote?: string | null;
}) {
  const farmId = nanoid();
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO farm (id, name, type, created_at) VALUES (?, ?, ?, ?)`,
    ).run(farmId, input.name, input.type, now);

    const roleIds = seedRolesForFarm(farmId);

    db.prepare(
      `INSERT INTO membership (id, farm_id, person_id, role_id) VALUES (?, ?, ?, ?)`,
    ).run(nanoid(), farmId, input.ownerId, roleIds.owner);

    if (input.managerId) {
      db.prepare(
        `INSERT INTO membership (id, farm_id, person_id, role_id) VALUES (?, ?, ?, ?)`,
      ).run(nanoid(), farmId, input.managerId, roleIds.manager);

      const revenueA = input.revenueA ?? 50;
      const revenueB = input.revenueB ?? 50;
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

export function personHasPermission(
  farmId: string,
  personId: string,
  permission: string,
) {
  const row = db
    .prepare(
      `SELECT 1 as ok
       FROM membership m
       JOIN role_permission rp ON rp.role_id = m.role_id
       WHERE m.farm_id = ? AND m.person_id = ? AND rp.permission = ?`,
    )
    .get(farmId, personId, permission) as { ok: number } | undefined;
  return Boolean(row);
}
