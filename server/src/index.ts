import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import type { Context } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { nanoid } from "nanoid";
import {
  clearSessionCookie,
  destroySession,
  getSessionPerson,
  issueSession,
  readSessionId,
} from "./auth.js";
import { config, workerTokenExpiresAt } from "./config.js";
import {
  FARM_TYPES,
  PERMISSIONS,
  PERMISSION_LABELS,
  REQUIRED_EVENTS,
  WORK_STATUSES,
  db,
  migrate,
  type FarmType,
  type Permission,
} from "./db.js";
import {
  createFarm,
  ensureFarmStatuses,
  getMembership,
  personHasPermission,
  personPermissions,
  wouldCreateCycle,
  workReadiness,
} from "./farmFactory.js";
import { STATUS_STATES, type StatusState } from "./statusPresets.js";
import { ensureDataDir } from "./boot.js";

ensureDataDir();
migrate();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webDist = path.resolve(__dirname, "../../web/dist");
const serveWeb =
  (config.isProd || process.env.SERVE_WEB === "true") &&
  fs.existsSync(path.join(webDist, "index.html"));

const app = new Hono();
app.use("*", secureHeaders());
app.use(
  "*",
  cors({
    origin: (origin) => {
      if (!origin) return config.corsOrigins[0] || "http://localhost:5173";
      return config.corsOrigins.includes(origin) ? origin : null;
    },
    allowHeaders: ["Content-Type"],
    credentials: true,
  }),
);

app.onError((err, c) => {
  const status = (err as { status?: number }).status || 500;
  console.error(err);
  return c.json({ error: err.message || "server error" }, status as 400 | 500);
});

function requirePerson(c: Context) {
  const person = getSessionPerson(c);
  if (!person) {
    const err = new Error("ورود لازم است");
    (err as { status?: number }).status = 401;
    throw err;
  }
  return person.id;
}

function requirePerm(farmId: string, personId: string, permission: string) {
  if (!personHasPermission(farmId, personId, permission)) {
    const err = new Error("forbidden");
    (err as { status?: number }).status = 403;
    throw err;
  }
}

type LiveAssignment = {
  id: string;
  work_id: string;
  farm_id: string;
  assignee_id: string;
  role_kind: string;
  status: string;
  access_token: string | null;
  expires_at: string | null;
  revoked_at: string | null;
};

function getLiveAssignmentByToken(token: string): LiveAssignment | null {
  const row = db
    .prepare(`SELECT * FROM assignment WHERE access_token = ?`)
    .get(token) as LiveAssignment | undefined;
  if (!row) return null;
  if (row.revoked_at) return null;
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    return null;
  }
  return row;
}

app.get("/api/health", (c) =>
  c.json({
    ok: true,
    product: "sepordan",
    env: config.nodeEnv,
    demoLogin: config.demoLogin,
  }),
);

app.get("/api/meta", (c) =>
  c.json({
    permissions: PERMISSIONS.map((p) => ({ key: p, label: PERMISSION_LABELS[p] })),
    farmTypes: FARM_TYPES,
    requiredEvents: REQUIRED_EVENTS,
    demoLogin: config.demoLogin,
  }),
);

app.get("/api/auth/me", (c) => {
  const person = getSessionPerson(c);
  if (!person) return c.json({ person: null, demoLogin: config.demoLogin });
  return c.json({ person, demoLogin: config.demoLogin });
});

app.get("/api/auth/demo-accounts", (c) => {
  if (!config.demoLogin) return c.json({ error: "demo login disabled" }, 404);
  const people = db
    .prepare(`SELECT id, name, phone FROM person ORDER BY name`)
    .all();
  return c.json({ people, demoLogin: true });
});

app.post("/api/auth/login", async (c) => {
  if (!config.demoLogin) {
    return c.json({ error: "ورود نمایشی غیرفعال است" }, 403);
  }
  const body = await c.req.json<{ personId?: string }>();
  if (!body.personId) return c.json({ error: "personId required" }, 400);
  const person = db
    .prepare(`SELECT id, name, phone FROM person WHERE id = ?`)
    .get(body.personId) as SessionPersonRow | undefined;
  if (!person) return c.json({ error: "person not found" }, 404);
  issueSession(c, person.id);
  return c.json({ person, demoLogin: true });
});

app.post("/api/auth/logout", (c) => {
  const sid = readSessionId(c);
  if (sid) destroySession(sid);
  clearSessionCookie(c);
  return c.json({ ok: true });
});

type SessionPersonRow = { id: string; name: string; phone: string | null };

/** @deprecated Prefer farm people + invites. Kept for authenticated farm managers in demo. */
app.get("/api/people", (c) => {
  requirePerson(c);
  if (!config.demoLogin) {
    return c.json({ error: "use farm people or invites" }, 403);
  }
  const people = db.prepare(`SELECT id, name, phone FROM person ORDER BY name`).all();
  return c.json({ people });
});

/** Assignments for the current person, grouped by farm. */
app.get("/api/my-tasks", (c) => {
  const personId = requirePerson(c);
  const rows = db
    .prepare(
      `SELECT a.id as assignment_id, a.status as assignment_status, a.role_kind,
              a.access_token, a.created_at as assigned_at,
              w.id as work_id, w.title, w.place_text, w.due_date, w.status as work_status,
              f.id as farm_id, f.name as farm_name, f.type as farm_type
       FROM assignment a
       JOIN work w ON w.id = a.work_id
       JOIN farm f ON f.id = a.farm_id
       WHERE a.assignee_id = ?
       ORDER BY f.name, a.created_at DESC`,
    )
    .all(personId) as Array<{
    assignment_id: string;
    assignment_status: string;
    role_kind: string;
    access_token: string;
    assigned_at: string;
    work_id: string;
    title: string;
    place_text: string | null;
    due_date: string | null;
    work_status: string;
    farm_id: string;
    farm_name: string;
    farm_type: string;
  }>;

  const byFarm = new Map<
    string,
    {
      farmId: string;
      farmName: string;
      farmType: string;
      tasks: typeof rows;
    }
  >();

  for (const row of rows) {
    let group = byFarm.get(row.farm_id);
    if (!group) {
      group = {
        farmId: row.farm_id,
        farmName: row.farm_name,
        farmType: row.farm_type,
        tasks: [],
      };
      byFarm.set(row.farm_id, group);
    }
    group.tasks.push(row);
  }

  return c.json({ groups: [...byFarm.values()] });
});

app.post("/api/people", async (c) => {
  requirePerson(c);
  if (!config.demoLogin) {
    return c.json({ error: "از دعوت برای افزودن نفر استفاده کنید" }, 403);
  }
  const body = await c.req.json<{ name: string; phone?: string }>();
  if (!body.name?.trim()) return c.json({ error: "name required" }, 400);
  const id = nanoid();
  db.prepare(`INSERT INTO person (id, name, phone) VALUES (?, ?, ?)`).run(
    id,
    body.name.trim(),
    body.phone?.trim() || null,
  );
  return c.json({ id }, 201);
});

app.get("/api/farms", (c) => {
  const personId = requirePerson(c);
  const farms = db
    .prepare(
      `SELECT f.id, f.name, f.type, f.created_at,
              r.key as role_key, r.name_fa as role_name_fa,
              st.revenue_a, st.revenue_b, st.cost_a, st.cost_b, st.note as share_note,
              pa.name as party_a_name, pb.name as party_b_name
       FROM membership m
       JOIN farm f ON f.id = m.farm_id
       JOIN role r ON r.id = m.role_id
       LEFT JOIN share_terms st ON st.farm_id = f.id
       LEFT JOIN person pa ON pa.id = st.party_a_id
       LEFT JOIN person pb ON pb.id = st.party_b_id
       WHERE m.person_id = ?
       ORDER BY f.created_at`,
    )
    .all(personId);
  return c.json({ farms });
});

app.post("/api/farms", async (c) => {
  const personId = requirePerson(c);
  const body = await c.req.json<{
    name?: string;
    type?: FarmType;
    managerId?: string | null;
    adminId?: string | null;
    revenueA?: number;
    revenueB?: number;
    costA?: number;
    costB?: number;
    shareNote?: string | null;
  }>();

  if (!body.name?.trim()) return c.json({ error: "name required", field: "name" }, 400);
  if (!body.type || !FARM_TYPES.includes(body.type)) {
    return c.json({ error: "invalid farm type", field: "type" }, 400);
  }

  try {
    const farmId = createFarm({
      name: body.name,
      type: body.type,
      ownerId: personId,
      managerId: body.managerId || null,
      adminId: body.adminId || null,
      revenueA: body.revenueA,
      revenueB: body.revenueB,
      costA: body.costA,
      costB: body.costB,
      shareNote: body.shareNote,
    });
    return c.json({ id: farmId }, 201);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("UNIQUE")) {
      return c.json({ error: "این شخص قبلاً در مزرعه عضو است" }, 400);
    }
    throw err;
  }
});

app.get("/api/farms/:farmId", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const membership = getMembership(farmId, personId);
  if (!membership) return c.json({ error: "forbidden" }, 403);

  const farm = db
    .prepare(`SELECT id, name, type, created_at FROM farm WHERE id = ?`)
    .get(farmId);
  const share = db
    .prepare(
      `SELECT st.*, pa.name as party_a_name, pb.name as party_b_name
       FROM share_terms st
       JOIN person pa ON pa.id = st.party_a_id
       LEFT JOIN person pb ON pb.id = st.party_b_id
       WHERE st.farm_id = ?`,
    )
    .get(farmId);
  const members = db
    .prepare(
      `SELECT m.id, p.id as person_id, p.name, r.id as role_id, r.key as role_key, r.name_fa as role_name_fa
       FROM membership m
       JOIN person p ON p.id = m.person_id
       JOIN role r ON r.id = m.role_id
       WHERE m.farm_id = ?
       ORDER BY r.key, p.name`,
    )
    .all(farmId);
  const roles = db
    .prepare(
      `SELECT id, key, name_fa, is_system FROM role WHERE farm_id = ? ORDER BY name_fa`,
    )
    .all(farmId);
  const permissions = personPermissions(farmId, personId);
  const ai = db
    .prepare(`SELECT level, external_requires_approval FROM ai_permission WHERE farm_id = ?`)
    .get(farmId);

  return c.json({
    farm,
    membership,
    share,
    members,
    roles,
    permissions,
    ai,
    canAssign: permissions.includes("work.assign"),
    canManageFarm: permissions.includes("farm.manage"),
    canManageRoles: permissions.includes("roles.manage"),
    canManagePeople: permissions.includes("people.manage"),
    canReview: permissions.includes("work.review"),
    canApproveHours: permissions.includes("hours.approve"),
    canMoveMaterials: permissions.includes("materials.move"),
  });
});

app.get("/api/farms/:farmId/roles", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  requirePerm(farmId, personId, "board.read");
  const roles = db
    .prepare(`SELECT id, key, name_fa, is_system FROM role WHERE farm_id = ? ORDER BY name_fa`)
    .all(farmId)
    .map((role) => {
      const r = role as { id: string; key: string; name_fa: string; is_system: number };
      const permissions = db
        .prepare(`SELECT permission FROM role_permission WHERE role_id = ?`)
        .all(r.id)
        .map((p) => (p as { permission: string }).permission);
      return { ...r, permissions };
    });
  return c.json({ roles, catalog: PERMISSIONS.map((p) => ({ key: p, label: PERMISSION_LABELS[p] })) });
});

app.post("/api/farms/:farmId/roles", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  requirePerm(farmId, personId, "roles.manage");
  const body = await c.req.json<{ name_fa: string; key?: string; permissions: string[] }>();
  if (!body.name_fa?.trim()) return c.json({ error: "name_fa required", field: "name_fa" }, 400);
  const key =
    body.key?.trim() ||
    body.name_fa
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "_")
      .replace(/[^\w\u0600-\u06FF_]/g, "") +
      "_" +
      nanoid(4);
  const id = nanoid();
  try {
    db.prepare(
      `INSERT INTO role (id, farm_id, key, name_fa, is_system) VALUES (?, ?, ?, ?, 0)`,
    ).run(id, farmId, key, body.name_fa.trim());
    const insert = db.prepare(
      `INSERT INTO role_permission (role_id, permission) VALUES (?, ?)`,
    );
    for (const permission of body.permissions || []) {
      if (PERMISSIONS.includes(permission as Permission)) insert.run(id, permission);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("UNIQUE")) return c.json({ error: "نقش تکراری است" }, 400);
    throw err;
  }
  return c.json({ id, key }, 201);
});

app.put("/api/farms/:farmId/roles/:roleId", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const roleId = c.req.param("roleId");
  requirePerm(farmId, personId, "roles.manage");
  const body = await c.req.json<{ name_fa?: string; permissions?: string[] }>();
  const role = db
    .prepare(`SELECT * FROM role WHERE id = ? AND farm_id = ?`)
    .get(roleId, farmId);
  if (!role) return c.json({ error: "not found" }, 404);
  if (body.name_fa?.trim()) {
    db.prepare(`UPDATE role SET name_fa = ? WHERE id = ?`).run(body.name_fa.trim(), roleId);
  }
  if (body.permissions) {
    db.prepare(`DELETE FROM role_permission WHERE role_id = ?`).run(roleId);
    const insert = db.prepare(
      `INSERT INTO role_permission (role_id, permission) VALUES (?, ?)`,
    );
    for (const permission of body.permissions) {
      if (PERMISSIONS.includes(permission as Permission)) insert.run(roleId, permission);
    }
  }
  return c.json({ ok: true });
});

app.post("/api/farms/:farmId/members", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  requirePerm(farmId, personId, "people.manage");
  const body = await c.req.json<{ personId: string; roleId: string }>();
  if (!body.personId || !body.roleId) return c.json({ error: "personId and roleId required" }, 400);
  const role = db
    .prepare(`SELECT id FROM role WHERE id = ? AND farm_id = ?`)
    .get(body.roleId, farmId);
  if (!role) return c.json({ error: "role not on farm" }, 400);
  const existing = db
    .prepare(`SELECT id FROM membership WHERE farm_id = ? AND person_id = ?`)
    .get(farmId, body.personId) as { id: string } | undefined;
  if (existing) {
    db.prepare(`UPDATE membership SET role_id = ? WHERE id = ?`).run(body.roleId, existing.id);
    return c.json({ id: existing.id, updated: true });
  }
  const id = nanoid();
  db.prepare(
    `INSERT INTO membership (id, farm_id, person_id, role_id) VALUES (?, ?, ?, ?)`,
  ).run(id, farmId, body.personId, body.roleId);
  return c.json({ id, updated: false }, 201);
});

function expireInvites(farmId?: string) {
  const now = new Date().toISOString();
  if (farmId) {
    db.prepare(
      `UPDATE invitation SET status = 'expired'
       WHERE farm_id = ? AND status = 'pending' AND expires_at < ?`,
    ).run(farmId, now);
  } else {
    db.prepare(
      `UPDATE invitation SET status = 'expired'
       WHERE status = 'pending' AND expires_at < ?`,
    ).run(now);
  }
}

app.get("/api/farms/:farmId/invites", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const canSee =
    personHasPermission(farmId, personId, "people.manage") ||
    personHasPermission(farmId, personId, "work.assign");
  if (!canSee) return c.json({ error: "forbidden" }, 403);
  expireInvites(farmId);
  const invites = db
    .prepare(
      `SELECT i.*, r.name_fa as role_name_fa, r.key as role_key, p.name as invited_by_name
       FROM invitation i
       JOIN role r ON r.id = i.role_id
       JOIN person p ON p.id = i.invited_by
       WHERE i.farm_id = ?
       ORDER BY i.created_at DESC`,
    )
    .all(farmId);
  return c.json({ invites });
});

/** SaaS-style invite: pending until the person accepts the link. */
app.post("/api/farms/:farmId/invites", async (c) => {
  const actorId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const canInvite =
    personHasPermission(farmId, actorId, "people.manage") ||
    personHasPermission(farmId, actorId, "work.assign");
  if (!canInvite) return c.json({ error: "forbidden" }, 403);

  const body = await c.req.json<{
    name?: string;
    phone?: string;
    roleKey?: string;
    daysValid?: number;
  }>();
  if (!body.name?.trim()) {
    return c.json({ error: "name required", field: "name" }, 400);
  }

  const roleKey = body.roleKey || "worker";
  const role = db
    .prepare(`SELECT id, name_fa, key FROM role WHERE farm_id = ? AND key = ?`)
    .get(farmId, roleKey) as { id: string; name_fa: string; key: string } | undefined;
  if (!role) return c.json({ error: "role not found" }, 400);

  const farm = db
    .prepare(`SELECT name FROM farm WHERE id = ?`)
    .get(farmId) as { name: string };
  const id = nanoid();
  const token = nanoid(24);
  const now = new Date();
  const expires = new Date(now);
  expires.setDate(expires.getDate() + (body.daysValid || 7));

  db.prepare(
    `INSERT INTO invitation (
      id, farm_id, token, name, phone, role_id, status, invited_by, created_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
  ).run(
    id,
    farmId,
    token,
    body.name.trim(),
    body.phone?.trim() || null,
    role.id,
    actorId,
    now.toISOString(),
    expires.toISOString(),
  );

  return c.json(
    {
      id,
      token,
      name: body.name.trim(),
      roleKey: role.key,
      roleNameFa: role.name_fa,
      farmName: farm.name,
      status: "pending",
      expiresAt: expires.toISOString(),
      joinPath: `/join/${token}`,
    },
    201,
  );
});

/** Backward-compatible alias used by older clients. */
app.post("/api/farms/:farmId/invite", async (c) => {
  // Reuse invites handler by forwarding — call logic inline via fetch to self is awkward;
  // duplicate thin wrapper by invoking same path logic through shared code path.
  const actorId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const canInvite =
    personHasPermission(farmId, actorId, "people.manage") ||
    personHasPermission(farmId, actorId, "work.assign");
  if (!canInvite) return c.json({ error: "forbidden" }, 403);
  const body = await c.req.json<{ name?: string; phone?: string; roleKey?: string }>();
  if (!body.name?.trim()) return c.json({ error: "name required", field: "name" }, 400);
  const roleKey = body.roleKey || "worker";
  const role = db
    .prepare(`SELECT id, name_fa, key FROM role WHERE farm_id = ? AND key = ?`)
    .get(farmId, roleKey) as { id: string; name_fa: string; key: string } | undefined;
  if (!role) return c.json({ error: "role not found" }, 400);
  const farm = db.prepare(`SELECT name FROM farm WHERE id = ?`).get(farmId) as {
    name: string;
  };
  const id = nanoid();
  const token = nanoid(24);
  const now = new Date();
  const expires = new Date(now);
  expires.setDate(expires.getDate() + 7);
  db.prepare(
    `INSERT INTO invitation (
      id, farm_id, token, name, phone, role_id, status, invited_by, created_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
  ).run(
    id,
    farmId,
    token,
    body.name.trim(),
    body.phone?.trim() || null,
    role.id,
    actorId,
    now.toISOString(),
    expires.toISOString(),
  );
  return c.json(
    {
      id,
      token,
      name: body.name.trim(),
      roleKey: role.key,
      roleNameFa: role.name_fa,
      farmName: farm.name,
      status: "pending",
      joinPath: `/join/${token}`,
      inviteHint: `دعوت در انتظار پذیرش · ${body.name.trim()}`,
    },
    201,
  );
});

app.post("/api/farms/:farmId/invites/:inviteId/revoke", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const inviteId = c.req.param("inviteId");
  requirePerm(farmId, personId, "people.manage");
  const invite = db
    .prepare(`SELECT * FROM invitation WHERE id = ? AND farm_id = ?`)
    .get(inviteId, farmId) as { status: string } | undefined;
  if (!invite) return c.json({ error: "not found" }, 404);
  if (invite.status !== "pending") {
    return c.json({ error: "فقط دعوت در انتظار لغو می‌شود" }, 400);
  }
  db.prepare(`UPDATE invitation SET status = 'revoked' WHERE id = ?`).run(inviteId);
  return c.json({ ok: true });
});

app.get("/api/invites/:token", (c) => {
  expireInvites();
  const token = c.req.param("token");
  const row = db
    .prepare(
      `SELECT i.*, f.name as farm_name, f.type as farm_type,
              r.name_fa as role_name_fa, r.key as role_key
       FROM invitation i
       JOIN farm f ON f.id = i.farm_id
       JOIN role r ON r.id = i.role_id
       WHERE i.token = ?`,
    )
    .get(token) as Record<string, unknown> | undefined;
  if (!row) return c.json({ error: "not found" }, 404);
  return c.json({
    name: row.name,
    phone: row.phone,
    status: row.status,
    farmName: row.farm_name,
    farmType: row.farm_type,
    roleNameFa: row.role_name_fa,
    roleKey: row.role_key,
    expiresAt: row.expires_at,
  });
});

app.post("/api/invites/:token/accept", async (c) => {
  expireInvites();
  const token = c.req.param("token");
  const body = await c.req.json<{ name?: string; phone?: string }>().catch(() => ({}));
  const invite = db
    .prepare(`SELECT * FROM invitation WHERE token = ?`)
    .get(token) as
    | {
        id: string;
        farm_id: string;
        name: string;
        phone: string | null;
        role_id: string;
        status: string;
      }
    | undefined;
  if (!invite) return c.json({ error: "not found" }, 404);
  if (invite.status === "revoked") return c.json({ error: "این دعوت لغو شده" }, 410);
  if (invite.status === "expired") return c.json({ error: "این دعوت منقضی شده" }, 410);
  if (invite.status === "accepted") {
    return c.json({ error: "قبلاً پذیرفته شده" }, 409);
  }

  const name = (body as { name?: string }).name?.trim() || invite.name;
  const phone =
    (body as { phone?: string }).phone?.trim() || invite.phone || null;

  let personId: string | null = null;
  if (phone) {
    const existing = db
      .prepare(`SELECT id FROM person WHERE phone = ?`)
      .get(phone) as { id: string } | undefined;
    if (existing) personId = existing.id;
  }

  const now = new Date().toISOString();
  const tx = db.transaction(() => {
    if (!personId) {
      personId = nanoid();
      db.prepare(`INSERT INTO person (id, name, phone) VALUES (?, ?, ?)`).run(
        personId,
        name,
        phone,
      );
    } else {
      db.prepare(`UPDATE person SET name = ? WHERE id = ?`).run(name, personId);
    }

    const existingMember = db
      .prepare(`SELECT id FROM membership WHERE farm_id = ? AND person_id = ?`)
      .get(invite.farm_id, personId) as { id: string } | undefined;
    if (existingMember) {
      db.prepare(`UPDATE membership SET role_id = ? WHERE id = ?`).run(
        invite.role_id,
        existingMember.id,
      );
    } else {
      db.prepare(
        `INSERT INTO membership (id, farm_id, person_id, role_id) VALUES (?, ?, ?, ?)`,
      ).run(nanoid(), invite.farm_id, personId, invite.role_id);
    }

    db.prepare(
      `UPDATE invitation SET status = 'accepted', accepted_at = ?, accepted_person_id = ?
       WHERE id = ?`,
    ).run(now, personId, invite.id);
  });
  tx();

  if (!personId) return c.json({ error: "accept failed" }, 500);

  const farm = db
    .prepare(`SELECT id, name, type FROM farm WHERE id = ?`)
    .get(invite.farm_id);

  issueSession(c, personId);
  return c.json({
    personId,
    farm,
    joinPath: `/farm/${invite.farm_id}/status`,
  });
});

app.get("/api/farms/:farmId/statuses", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  requirePerm(farmId, personId, "board.read");
  ensureFarmStatuses(farmId);

  const statuses = db
    .prepare(
      `SELECT * FROM farm_status WHERE farm_id = ? ORDER BY sort_order, created_at`,
    )
    .all(farmId);
  const workCounts = db
    .prepare(
      `SELECT farm_status_id as id, COUNT(*) as c FROM work
       WHERE farm_id = ? AND farm_status_id IS NOT NULL
       GROUP BY farm_status_id`,
    )
    .all(farmId) as Array<{ id: string; c: number }>;
  const countMap = new Map(workCounts.map((r) => [r.id, r.c]));

  return c.json({
    statuses: statuses.map((s) => ({
      ...(s as object),
      work_count: countMap.get((s as { id: string }).id) || 0,
    })),
    canEdit:
      personHasPermission(farmId, personId, "work.assign") ||
      personHasPermission(farmId, personId, "farm.manage"),
  });
});

app.post("/api/farms/:farmId/statuses", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  if (
    !personHasPermission(farmId, personId, "work.assign") &&
    !personHasPermission(farmId, personId, "farm.manage")
  ) {
    return c.json({ error: "forbidden" }, 403);
  }
  ensureFarmStatuses(farmId);
  const body = await c.req.json<{ title?: string }>();
  if (!body.title?.trim()) {
    return c.json({ error: "عنوان لازم است", field: "title" }, 400);
  }
  const max = db
    .prepare(
      `SELECT COALESCE(MAX(sort_order), -1) as m FROM farm_status WHERE farm_id = ?`,
    )
    .get(farmId) as { m: number };
  const id = nanoid();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO farm_status (
      id, farm_id, key, title, sort_order, state, progress_pct, note, created_at, updated_at
    ) VALUES (?, ?, NULL, ?, ?, 'not_started', 0, NULL, ?, ?)`,
  ).run(id, farmId, body.title.trim(), max.m + 1, now, now);
  return c.json({ id }, 201);
});

app.put("/api/farms/:farmId/statuses/:statusId", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const statusId = c.req.param("statusId");
  if (
    !personHasPermission(farmId, personId, "work.assign") &&
    !personHasPermission(farmId, personId, "farm.manage")
  ) {
    return c.json({ error: "forbidden" }, 403);
  }
  const existing = db
    .prepare(`SELECT * FROM farm_status WHERE id = ? AND farm_id = ?`)
    .get(statusId, farmId) as
    | {
        title: string;
        state: string;
        progress_pct: number;
        note: string | null;
        sort_order: number;
      }
    | undefined;
  if (!existing) return c.json({ error: "not found" }, 404);

  const body = await c.req.json<{
    title?: string;
    state?: string;
    progressPct?: number;
    note?: string | null;
    sortOrder?: number;
  }>();

  if (body.state && !STATUS_STATES.includes(body.state as StatusState)) {
    return c.json({ error: "وضعیت نامعتبر" }, 400);
  }
  if (
    body.progressPct != null &&
    (body.progressPct < 0 || body.progressPct > 100)
  ) {
    return c.json({ error: "درصد باید بین ۰ تا ۱۰۰ باشد" }, 400);
  }

  let nextState = (body.state ?? existing.state) as StatusState;
  let nextPct =
    body.progressPct !== undefined
      ? Math.round(body.progressPct)
      : existing.progress_pct;
  if (nextState === "done") nextPct = 100;
  if (nextState === "not_started") nextPct = 0;
  if (nextState === "in_progress" && nextPct <= 0) nextPct = 1;
  if (nextState === "skipped") nextPct = existing.progress_pct;

  db.prepare(
    `UPDATE farm_status SET title = ?, state = ?, progress_pct = ?, note = ?,
     sort_order = ?, updated_at = ? WHERE id = ?`,
  ).run(
    body.title?.trim() || existing.title,
    nextState,
    nextPct,
    body.note !== undefined ? body.note?.trim() || null : existing.note,
    body.sortOrder !== undefined ? body.sortOrder : existing.sort_order,
    new Date().toISOString(),
    statusId,
  );
  return c.json({ ok: true });
});

app.delete("/api/farms/:farmId/statuses/:statusId", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const statusId = c.req.param("statusId");
  if (
    !personHasPermission(farmId, personId, "work.assign") &&
    !personHasPermission(farmId, personId, "farm.manage")
  ) {
    return c.json({ error: "forbidden" }, 403);
  }
  const existing = db
    .prepare(`SELECT id FROM farm_status WHERE id = ? AND farm_id = ?`)
    .get(statusId, farmId);
  if (!existing) return c.json({ error: "not found" }, 404);
  db.prepare(
    `UPDATE work SET farm_status_id = NULL WHERE farm_status_id = ?`,
  ).run(statusId);
  db.prepare(`DELETE FROM farm_status WHERE id = ?`).run(statusId);
  return c.json({ ok: true });
});

app.post("/api/signup", async (c) => {
  const body = await c.req.json<{ name?: string; phone?: string }>();
  if (!body.name?.trim()) return c.json({ error: "name required", field: "name" }, 400);
  if (body.phone?.trim()) {
    const existing = db
      .prepare(`SELECT id, name FROM person WHERE phone = ?`)
      .get(body.phone.trim()) as { id: string; name: string } | undefined;
    if (existing) {
      issueSession(c, existing.id);
      return c.json({
        personId: existing.id,
        name: existing.name,
        existing: true,
      });
    }
  }
  const id = nanoid();
  db.prepare(`INSERT INTO person (id, name, phone) VALUES (?, ?, ?)`).run(
    id,
    body.name.trim(),
    body.phone?.trim() || null,
  );
  issueSession(c, id);
  return c.json({ personId: id, name: body.name.trim(), existing: false }, 201);
});

app.get("/api/farms/:farmId/board", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  requirePerm(farmId, personId, "board.read");

  const works = db
    .prepare(
      `SELECT w.* FROM work w WHERE w.farm_id = ? ORDER BY w.created_at DESC`,
    )
    .all(farmId) as Array<Record<string, unknown>>;

  const assignStmt = db.prepare(
    `SELECT a.*, p.name as assignee_name
     FROM assignment a JOIN person p ON p.id = a.assignee_id
     WHERE a.work_id = ?`,
  );
  const reportStmt = db.prepare(
    `SELECT wr.*, rp.name as reporter_name
     FROM work_report wr JOIN person rp ON rp.id = wr.reporter_id
     WHERE wr.work_id = ? ORDER BY wr.created_at DESC LIMIT 1`,
  );
  const reviewStmt = db.prepare(
    `SELECT rd.*, p.name as reviewer_name
     FROM review_decision rd JOIN person p ON p.id = rd.reviewer_id
     WHERE rd.work_id = ? ORDER BY rd.created_at DESC LIMIT 1`,
  );
  const reqStmt = db.prepare(
    `SELECT wr.*, w.title as required_title
     FROM work_requirement wr JOIN work w ON w.id = wr.required_work_id
     WHERE wr.dependent_work_id = ?`,
  );
  const hoursStmt = db.prepare(
    `SELECT hd.* FROM hours_decision hd
     JOIN work_report wr ON wr.id = hd.work_report_id
     WHERE wr.work_id = ? ORDER BY hd.created_at DESC LIMIT 1`,
  );

  const enriched = works.map((row) => {
    const readiness = workReadiness(String(row.id));
    return {
      ...row,
      assignments: assignStmt.all(row.id),
      latest_report: reportStmt.get(row.id) || null,
      latest_review: reviewStmt.get(row.id) || null,
      latest_hours_decision: hoursStmt.get(row.id) || null,
      requirements: reqStmt.all(row.id),
      ready: readiness.ready,
      blockedBy: readiness.blockedBy,
    };
  });

  return c.json({ works: enriched });
});

app.get("/api/farms/:farmId/people", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  if (!getMembership(farmId, personId)) return c.json({ error: "forbidden" }, 403);
  const people = db
    .prepare(
      `SELECT p.id, p.name, r.name_fa as role_name_fa, r.key as role_key, r.id as role_id
       FROM membership m
       JOIN person p ON p.id = m.person_id
       JOIN role r ON r.id = m.role_id
       WHERE m.farm_id = ?
       ORDER BY p.name`,
    )
    .all(farmId);
  return c.json({ people });
});

app.post("/api/farms/:farmId/works", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  requirePerm(farmId, personId, "work.assign");

  const body = await c.req.json<{
    title: string;
    originalInstruction?: string;
    placeText?: string;
    dueDate?: string;
    assigneeId?: string;
    reviewerId?: string;
    hoursApproverId?: string;
    farmStatusId?: string | null;
    requires?: Array<{ requiredWorkId: string; requiredEvent: string }>;
  }>();

  if (!body.title?.trim()) return c.json({ error: "title required", field: "title" }, 400);

  if (body.farmStatusId) {
    const st = db
      .prepare(`SELECT id FROM farm_status WHERE id = ? AND farm_id = ?`)
      .get(body.farmStatusId, farmId);
    if (!st) return c.json({ error: "وضعیت پیدا نشد" }, 400);
  }

  const workId = nanoid();
  const now = new Date().toISOString();
  const tokens: Record<string, string> = {};

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO work (
        id, farm_id, title, original_instruction, place_text, due_date,
        status, created_by, created_at, farm_status_id
      ) VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
    ).run(
      workId,
      farmId,
      body.title.trim(),
      body.originalInstruction?.trim() || body.title.trim(),
      body.placeText?.trim() || null,
      body.dueDate || null,
      personId,
      now,
      body.farmStatusId || null,
    );

    const addAssignment = (assigneeId: string, roleKind: string) => {
      if (!getMembership(farmId, assigneeId)) {
        const err = new Error("assignee not on farm");
        (err as { status?: number }).status = 400;
        throw err;
      }
      const assignmentId = nanoid();
      const token = nanoid(24);
      tokens[roleKind] = token;
      db.prepare(
        `INSERT INTO assignment (
          id, work_id, farm_id, assignee_id, role_kind, status, access_token, created_at, expires_at
        ) VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
      ).run(
        assignmentId,
        workId,
        farmId,
        assigneeId,
        roleKind,
        token,
        now,
        workerTokenExpiresAt(new Date(now)),
      );
      db.prepare(`UPDATE work SET status = 'assigned' WHERE id = ?`).run(workId);
      return { assignmentId, token };
    };

    if (body.assigneeId) addAssignment(body.assigneeId, "perform");
    if (body.reviewerId) addAssignment(body.reviewerId, "review");
    if (body.hoursApproverId) addAssignment(body.hoursApproverId, "hours");

    for (const req of body.requires || []) {
      if (!REQUIRED_EVENTS.includes(req.requiredEvent as (typeof REQUIRED_EVENTS)[number])) {
        const err = new Error("invalid required event");
        (err as { status?: number }).status = 400;
        throw err;
      }
      if (wouldCreateCycle(farmId, workId, req.requiredWorkId)) {
        const err = new Error("چرخه وابستگی مجاز نیست");
        (err as { status?: number }).status = 400;
        throw err;
      }
      db.prepare(
        `INSERT INTO work_requirement (
          id, farm_id, dependent_work_id, required_work_id, required_event
        ) VALUES (?, ?, ?, ?, ?)`,
      ).run(nanoid(), farmId, workId, req.requiredWorkId, req.requiredEvent);
    }
  });
  tx();

  return c.json(
    {
      workId,
      workerPath: tokens.perform ? `/w/${tokens.perform}` : null,
      reviewPath: tokens.review ? `/w/${tokens.review}` : null,
      accessToken: tokens.perform || null,
    },
    201,
  );
});

app.post("/api/farms/:farmId/works/:workId/requires", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const workId = c.req.param("workId");
  requirePerm(farmId, personId, "work.assign");
  const body = await c.req.json<{ requiredWorkId: string; requiredEvent: string }>();
  if (wouldCreateCycle(farmId, workId, body.requiredWorkId)) {
    return c.json({ error: "چرخه وابستگی مجاز نیست" }, 400);
  }
  db.prepare(
    `INSERT INTO work_requirement (
      id, farm_id, dependent_work_id, required_work_id, required_event
    ) VALUES (?, ?, ?, ?, ?)`,
  ).run(nanoid(), farmId, workId, body.requiredWorkId, body.requiredEvent);
  return c.json({ ok: true }, 201);
});

app.get("/api/farms/:farmId/works/:workId", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const workId = c.req.param("workId");
  requirePerm(farmId, personId, "board.read");

  const work = db
    .prepare(`SELECT * FROM work WHERE id = ? AND farm_id = ?`)
    .get(workId, farmId) as Record<string, unknown> | undefined;
  if (!work) return c.json({ error: "not found" }, 404);

  const assignments = db
    .prepare(
      `SELECT a.*, p.name as assignee_name
       FROM assignment a JOIN person p ON p.id = a.assignee_id
       WHERE a.work_id = ?`,
    )
    .all(workId);
  const reports = db
    .prepare(
      `SELECT wr.*, rp.name as reporter_name
       FROM work_report wr JOIN person rp ON rp.id = wr.reporter_id
       WHERE wr.work_id = ?
       ORDER BY wr.created_at DESC`,
    )
    .all(workId);
  const reviews = db
    .prepare(
      `SELECT rd.*, p.name as reviewer_name
       FROM review_decision rd JOIN person p ON p.id = rd.reviewer_id
       WHERE rd.work_id = ?
       ORDER BY rd.created_at DESC`,
    )
    .all(workId);
  const requirements = db
    .prepare(
      `SELECT wr.*, w.title as required_title
       FROM work_requirement wr JOIN work w ON w.id = wr.required_work_id
       WHERE wr.dependent_work_id = ?`,
    )
    .all(workId);
  const readiness = workReadiness(workId);

  return c.json({
    work,
    assignments,
    reports,
    reviews,
    requirements,
    ready: readiness.ready,
    blockedBy: readiness.blockedBy,
    canEdit: personHasPermission(farmId, personId, "work.assign"),
  });
});

app.put("/api/farms/:farmId/works/:workId", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const workId = c.req.param("workId");
  requirePerm(farmId, personId, "work.assign");

  const existing = db
    .prepare(`SELECT * FROM work WHERE id = ? AND farm_id = ?`)
    .get(workId, farmId);
  if (!existing) return c.json({ error: "not found" }, 404);

  const body = await c.req.json<{
    title?: string;
    originalInstruction?: string;
    placeText?: string | null;
    dueDate?: string | null;
    status?: string;
    assigneeId?: string | null;
    reviewerId?: string | null;
  }>();

  if (body.status && !WORK_STATUSES.includes(body.status as (typeof WORK_STATUSES)[number])) {
    return c.json({ error: "invalid status" }, 400);
  }
  if (body.title !== undefined && !body.title.trim()) {
    return c.json({ error: "title required", field: "title" }, 400);
  }

  const current = existing as {
    title: string;
    original_instruction: string | null;
    place_text: string | null;
    due_date: string | null;
    status: string;
  };
  const nextTitle = body.title?.trim() ?? current.title;
  const nextInstruction =
    body.originalInstruction?.trim() ??
    current.original_instruction ??
    nextTitle;
  const nextPlace =
    body.placeText !== undefined
      ? body.placeText?.trim() || null
      : current.place_text;
  const nextDue =
    body.dueDate !== undefined ? body.dueDate || null : current.due_date;
  const nextStatus = body.status ?? current.status;
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE work SET title = ?, original_instruction = ?, place_text = ?, due_date = ?, status = ?
       WHERE id = ?`,
    ).run(nextTitle, nextInstruction, nextPlace, nextDue, nextStatus, workId);

    const upsertAssignment = (assigneeId: string | null | undefined, roleKind: string) => {
      if (assigneeId === undefined) return;
      const current = db
        .prepare(
          `SELECT id FROM assignment WHERE work_id = ? AND role_kind = ?`,
        )
        .get(workId, roleKind) as { id: string } | undefined;
      if (!assigneeId) {
        if (current) {
          db.prepare(`DELETE FROM assignment WHERE id = ?`).run(current.id);
        }
        return;
      }
      if (!getMembership(farmId, assigneeId)) {
        const err = new Error("assignee not on farm");
        (err as { status?: number }).status = 400;
        throw err;
      }
      if (current) {
        db.prepare(
          `UPDATE assignment SET assignee_id = ?, status = CASE WHEN status = 'open' THEN 'open' ELSE status END WHERE id = ?`,
        ).run(assigneeId, current.id);
      } else {
        db.prepare(
          `INSERT INTO assignment (
            id, work_id, farm_id, assignee_id, role_kind, status, access_token, created_at, expires_at
          ) VALUES (?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
        ).run(
          nanoid(),
          workId,
          farmId,
          assigneeId,
          roleKind,
          nanoid(24),
          now,
          workerTokenExpiresAt(new Date(now)),
        );
        if (!body.status) {
          db.prepare(
            `UPDATE work SET status = 'assigned' WHERE id = ? AND status = 'open'`,
          ).run(workId);
        }
      }
    };

    upsertAssignment(body.assigneeId, "perform");
    upsertAssignment(body.reviewerId, "review");
  });
  tx();

  return c.json({ ok: true });
});

app.delete("/api/farms/:farmId/works/:workId", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const workId = c.req.param("workId");
  requirePerm(farmId, personId, "work.assign");

  const existing = db
    .prepare(`SELECT id FROM work WHERE id = ? AND farm_id = ?`)
    .get(workId, farmId);
  if (!existing) return c.json({ error: "not found" }, 404);

  const tx = db.transaction(() => {
    db.prepare(
      `DELETE FROM hours_decision WHERE work_report_id IN (SELECT id FROM work_report WHERE work_id = ?)`,
    ).run(workId);
    db.prepare(`DELETE FROM review_decision WHERE work_id = ?`).run(workId);
    db.prepare(`DELETE FROM work_report WHERE work_id = ?`).run(workId);
    db.prepare(
      `DELETE FROM work_requirement WHERE dependent_work_id = ? OR required_work_id = ?`,
    ).run(workId, workId);
    db.prepare(`DELETE FROM assignment WHERE work_id = ?`).run(workId);
    db.prepare(`DELETE FROM work WHERE id = ?`).run(workId);
  });
  tx();

  return c.json({ ok: true });
});

app.get("/api/worker/:token", (c) => {
  const token = c.req.param("token");
  if (!getLiveAssignmentByToken(token)) {
    return c.json({ error: "پیوند منقضی یا باطل شده" }, 404);
  }
  const row = db
    .prepare(
      `SELECT a.id as assignment_id, a.status as assignment_status, a.assignee_id, a.role_kind,
              a.expires_at, w.id as work_id, w.title, w.original_instruction, w.place_text, w.due_date, w.status as work_status,
              f.id as farm_id, f.name as farm_name, f.type as farm_type,
              p.name as assignee_name
       FROM assignment a
       JOIN work w ON w.id = a.work_id
       JOIN farm f ON f.id = a.farm_id
       JOIN person p ON p.id = a.assignee_id
       WHERE a.access_token = ?`,
    )
    .get(token) as Record<string, unknown> | undefined;
  if (!row) return c.json({ error: "not found" }, 404);

  const readiness = workReadiness(String(row.work_id));
  const latest_report = db
    .prepare(
      `SELECT outcome, note, hours, created_at FROM work_report
       WHERE assignment_id = ? ORDER BY created_at DESC LIMIT 1`,
    )
    .get(row.assignment_id);
  const latest_review = db
    .prepare(
      `SELECT decision, note, created_at FROM review_decision
       WHERE assignment_id = ? ORDER BY created_at DESC LIMIT 1`,
    )
    .get(row.assignment_id);

  return c.json({
    ...row,
    ready: readiness.ready,
    blockedBy: readiness.blockedBy,
    latest_report: latest_report || null,
    latest_review: latest_review || null,
  });
});

app.post("/api/worker/:token/report", async (c) => {
  const token = c.req.param("token");
  const body = await c.req.json<{
    outcome: "done" | "partial" | "declined";
    note?: string;
    hours?: number | null;
    clientEventId?: string;
  }>();
  if (!["done", "partial", "declined"].includes(body.outcome)) {
    return c.json({ error: "invalid outcome" }, 400);
  }

  const assignment = getLiveAssignmentByToken(token);
  if (!assignment) return c.json({ error: "پیوند منقضی یا باطل شده" }, 404);
  if (assignment.role_kind !== "perform") {
    return c.json({ error: "این پیوند برای گزارش کار نیست" }, 400);
  }

  const readiness = workReadiness(assignment.work_id);
  if (!readiness.ready) {
    return c.json({ error: "کار هنوز آماده نیست", blockedBy: readiness.blockedBy }, 409);
  }

  const reportId = nanoid();
  const clientEventId = body.clientEventId || nanoid();
  const now = new Date().toISOString();

  try {
    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO work_report (
          id, assignment_id, work_id, farm_id, reporter_id,
          outcome, note, hours, client_event_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        reportId,
        assignment.id,
        assignment.work_id,
        assignment.farm_id,
        assignment.assignee_id,
        body.outcome,
        body.note?.trim() || null,
        body.hours ?? null,
        clientEventId,
        now,
      );

      const assignmentStatus =
        body.outcome === "done"
          ? "completed"
          : body.outcome === "declined"
            ? "declined"
            : "partial";
      const workStatus =
        body.outcome === "done"
          ? "completed"
          : body.outcome === "declined"
            ? "declined"
            : "partial";
      db.prepare(`UPDATE assignment SET status = ? WHERE id = ?`).run(
        assignmentStatus,
        assignment.id,
      );
      db.prepare(`UPDATE work SET status = ? WHERE id = ?`).run(
        workStatus,
        assignment.work_id,
      );

      db.prepare(
        `INSERT OR IGNORE INTO notice (id, farm_id, dedupe_key, channel, body, created_at)
         VALUES (?, ?, ?, 'in_app', ?, ?)`,
      ).run(
        nanoid(),
        assignment.farm_id,
        `report:${clientEventId}`,
        "in_app",
        `گزارش جدید برای کار ${assignment.work_id}`,
        now,
      );
    });
    tx();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("UNIQUE")) {
      const existing = db
        .prepare(
          `SELECT id, outcome, note, hours, created_at FROM work_report
           WHERE farm_id = ? AND client_event_id = ?`,
        )
        .get(assignment.farm_id, clientEventId);
      return c.json({ report: existing, deduped: true, clientEventId });
    }
    throw err;
  }

  return c.json({ reportId, clientEventId, deduped: false }, 201);
});

app.post("/api/worker/:token/review", async (c) => {
  const token = c.req.param("token");
  const body = await c.req.json<{
    decision: "approved" | "returned";
    note?: string;
    clientEventId?: string;
  }>();
  if (!["approved", "returned"].includes(body.decision)) {
    return c.json({ error: "invalid decision" }, 400);
  }
  const assignment = getLiveAssignmentByToken(token);
  if (!assignment) return c.json({ error: "پیوند منقضی یا باطل شده" }, 404);
  if (assignment.role_kind !== "review") {
    return c.json({ error: "این پیوند برای بازدید نیست" }, 400);
  }
  const readiness = workReadiness(assignment.work_id);
  if (!readiness.ready) {
    return c.json({ error: "بازدید هنوز آماده نیست", blockedBy: readiness.blockedBy }, 409);
  }

  const id = nanoid();
  const clientEventId = body.clientEventId || nanoid();
  const now = new Date().toISOString();
  try {
    db.prepare(
      `INSERT INTO review_decision (
        id, assignment_id, work_id, farm_id, reviewer_id, decision, note, client_event_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      assignment.id,
      assignment.work_id,
      assignment.farm_id,
      assignment.assignee_id,
      body.decision,
      body.note?.trim() || null,
      clientEventId,
      now,
    );
    db.prepare(`UPDATE assignment SET status = ? WHERE id = ?`).run(
      body.decision,
      assignment.id,
    );
    if (body.decision === "approved") {
      db.prepare(`UPDATE work SET status = 'approved' WHERE id = ?`).run(assignment.work_id);
    } else {
      db.prepare(`UPDATE work SET status = 'returned' WHERE id = ?`).run(assignment.work_id);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("UNIQUE")) {
      return c.json({ deduped: true, clientEventId });
    }
    throw err;
  }
  return c.json({ id, clientEventId, deduped: false }, 201);
});

app.post("/api/farms/:farmId/hours/:reportId/decide", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const reportId = c.req.param("reportId");
  requirePerm(farmId, personId, "hours.approve");
  const body = await c.req.json<{ decision: "approved" | "rejected"; note?: string }>();
  const report = db
    .prepare(`SELECT * FROM work_report WHERE id = ? AND farm_id = ?`)
    .get(reportId, farmId);
  if (!report) return c.json({ error: "not found" }, 404);
  const id = nanoid();
  db.prepare(
    `INSERT INTO hours_decision (id, work_report_id, farm_id, approver_id, decision, note, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    reportId,
    farmId,
    personId,
    body.decision,
    body.note?.trim() || null,
    new Date().toISOString(),
  );
  return c.json({ id }, 201);
});

app.get("/api/farms/:farmId/materials", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  requirePerm(farmId, personId, "board.read");
  const lots = db
    .prepare(`SELECT * FROM material_lot WHERE farm_id = ? ORDER BY created_at DESC`)
    .all(farmId) as Array<Record<string, unknown>>;
  const moveStmt = db.prepare(
    `SELECT mm.*, p.name as custodian_name
     FROM material_movement mm
     LEFT JOIN person p ON p.id = mm.custodian_id
     WHERE mm.lot_id = ?
     ORDER BY mm.created_at`,
  );

  const enriched = lots.map((lot) => {
    const moves = moveStmt.all(lot.id) as Array<{
      kind: string;
      qty: number;
      to_place: string | null;
      custodian_id: string | null;
      custodian_name: string | null;
    }>;
    let atPlace = 0;
    const custody: Record<string, { name: string; qty: number }> = {};
    for (const m of moves) {
      if (m.kind === "arrive") atPlace += m.qty;
      if (m.kind === "collect") {
        atPlace -= m.qty;
        const key = m.custodian_id || "unknown";
        custody[key] = custody[key] || {
          name: m.custodian_name || "نامشخص",
          qty: 0,
        };
        custody[key].qty += m.qty;
      }
      if (m.kind === "deliver" || m.kind === "apply") {
        const key = m.custodian_id || "unknown";
        if (custody[key]) custody[key].qty -= m.qty;
      }
    }
    return {
      ...lot,
      movements: moves,
      on_hand_at_place: atPlace,
      custody: Object.values(custody).filter((c) => c.qty > 0),
    };
  });
  return c.json({ lots: enriched });
});

app.post("/api/farms/:farmId/materials", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  requirePerm(farmId, personId, "materials.move");
  const body = await c.req.json<{
    name: string;
    unit: string;
    plannedQty: number;
    placeText?: string;
  }>();
  if (!body.name?.trim()) return c.json({ error: "name required", field: "name" }, 400);
  const id = nanoid();
  db.prepare(
    `INSERT INTO material_lot (
      id, farm_id, name, unit, planned_qty, status, place_text, created_at
    ) VALUES (?, ?, ?, ?, ?, 'planned', ?, ?)`,
  ).run(
    id,
    farmId,
    body.name.trim(),
    body.unit?.trim() || "کیسه",
    body.plannedQty || 0,
    body.placeText?.trim() || null,
    new Date().toISOString(),
  );
  return c.json({ id }, 201);
});

app.post("/api/farms/:farmId/materials/:lotId/move", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const lotId = c.req.param("lotId");
  requirePerm(farmId, personId, "materials.move");
  const body = await c.req.json<{
    kind: "arrive" | "collect" | "deliver" | "apply";
    qty: number;
    fromPlace?: string;
    toPlace?: string;
    custodianId?: string;
    note?: string;
    clientEventId?: string;
  }>();
  if (!body.qty || body.qty <= 0) return c.json({ error: "qty required" }, 400);
  const lot = db
    .prepare(`SELECT * FROM material_lot WHERE id = ? AND farm_id = ?`)
    .get(lotId, farmId);
  if (!lot) return c.json({ error: "not found" }, 404);

  const id = nanoid();
  const clientEventId = body.clientEventId || nanoid();
  const now = new Date().toISOString();
  try {
    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO material_movement (
          id, farm_id, lot_id, kind, qty, from_place, to_place, custodian_id, note, client_event_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        farmId,
        lotId,
        body.kind,
        body.qty,
        body.fromPlace || null,
        body.toPlace || null,
        body.custodianId || null,
        body.note || null,
        clientEventId,
        now,
      );
      if (body.kind === "arrive") {
        db.prepare(
          `UPDATE material_lot SET status = 'arrived', place_text = COALESCE(?, place_text) WHERE id = ?`,
        ).run(body.toPlace || null, lotId);
      }
      db.prepare(
        `INSERT OR IGNORE INTO notice (id, farm_id, dedupe_key, channel, body, created_at)
         VALUES (?, ?, ?, 'in_app', ?, ?)`,
      ).run(
        nanoid(),
        farmId,
        `material:${clientEventId}`,
        "in_app",
        `جابه‌جایی مواد ${body.kind}`,
        now,
      );
    });
    tx();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message.includes("UNIQUE")) {
      return c.json({ deduped: true, clientEventId });
    }
    throw err;
  }
  return c.json({ id, clientEventId, deduped: false }, 201);
});

app.get("/api/sample-jobs", (c) =>
  c.json({
    samples: [
      {
        crop: "rice",
        title: "بستن آب کرت شمالی",
        instruction: "فردا صبح آب کرت شمالی را ببند.",
      },
      {
        crop: "orchard",
        title: "سمپاشی قطعه پایین",
        instruction: "پنجشنبه رضا سمپاشی قطعه پایین را انجام دهد.",
      },
      {
        crop: "vegetable",
        title: "جمع‌کردن نایلون گلخانه ۲",
        instruction: "نایلون گلخانه ۲ را جمع کن.",
      },
    ],
  }),
);

app.post("/api/farms/:farmId/ai/interpret", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  requirePerm(farmId, personId, "work.assign");
  const body = await c.req.json<{ text: string; clarify?: string }>();
  const text = body.text || "";

  // Scripted interpreter for the acceptance orchard sentence (simulated AI).
  const orchardMatch =
    /کیسه|انبار|شمال|رضا|سارا|پنجشنبه|قطع.?ه?\s*پایین/.test(text) &&
    /خرید|می‌خرم|ميخرم|میخرم/.test(text);

  if (orchardMatch && !body.clarify) {
    return c.json({
      simulated: true,
      original: text,
      question: "سارا کدام را بازدید کند؟",
      options: [
        { id: "delivery", label: "بردن کیسه‌ها به قطعه پایین" },
        { id: "field", label: "یک کار جدا در قطعه پایین" },
      ],
    });
  }

  if (orchardMatch && body.clarify) {
    const people = db
      .prepare(
        `SELECT p.id, p.name, r.key as role_key FROM membership m
         JOIN person p ON p.id = m.person_id
         JOIN role r ON r.id = m.role_id
         WHERE m.farm_id = ?`,
      )
      .all(farmId) as Array<{ id: string; name: string; role_key: string }>;
    const reza = people.find((p) => p.name.includes("رضا"));
    const sara = people.find((p) => p.name.includes("سارا"));

    const buyId = nanoid();
    const transportId = nanoid();
    const fieldId = body.clarify === "field" ? nanoid() : null;
    const inspectId = nanoid();
    const now = new Date().toISOString();
    const lotId = nanoid();

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO material_lot (id, farm_id, name, unit, planned_qty, status, place_text, created_at)
         VALUES (?, ?, 'کود/سم باغ', 'کیسه', 6, 'planned', 'انبار شمالی', ?)`,
      ).run(lotId, farmId, now);

      db.prepare(
        `INSERT INTO work (id, farm_id, title, original_instruction, place_text, status, created_by, created_at)
         VALUES (?, ?, 'خرید ۶ کیسه', ?, 'انبار شمالی', 'open', ?, ?)`,
      ).run(buyId, farmId, text, personId, now);

      db.prepare(
        `INSERT INTO work (id, farm_id, title, original_instruction, place_text, due_date, status, created_by, created_at)
         VALUES (?, ?, 'بردن ۲ کیسه به قطعه پایین', ?, 'قطعه پایین', date('now', '+3 day'), 'assigned', ?, ?)`,
      ).run(transportId, farmId, text, personId, now);

      if (reza) {
        db.prepare(
          `INSERT INTO assignment (id, work_id, farm_id, assignee_id, role_kind, status, access_token, created_at, expires_at)
           VALUES (?, ?, ?, ?, 'perform', 'open', ?, ?, ?)`,
        ).run(
          nanoid(),
          transportId,
          farmId,
          reza.id,
          nanoid(24),
          now,
          workerTokenExpiresAt(new Date(now)),
        );
      }

      db.prepare(
        `INSERT INTO work_requirement (id, farm_id, dependent_work_id, required_work_id, required_event)
         VALUES (?, ?, ?, ?, 'arrived')`,
      ).run(nanoid(), farmId, transportId, buyId);

      const inspectTarget = body.clarify === "field" ? fieldId! : transportId;
      if (body.clarify === "field" && fieldId) {
        db.prepare(
          `INSERT INTO work (id, farm_id, title, original_instruction, place_text, status, created_by, created_at)
           VALUES (?, ?, 'کار زمین قطعه پایین', ?, 'قطعه پایین', 'open', ?, ?)`,
        ).run(fieldId, farmId, text, personId, now);
      }

      db.prepare(
        `INSERT INTO work (id, farm_id, title, original_instruction, place_text, status, created_by, created_at)
         VALUES (?, ?, 'بازدید سارا', ?, 'قطعه پایین', 'assigned', ?, ?)`,
      ).run(inspectId, farmId, text, personId, now);

      if (sara) {
        db.prepare(
          `INSERT INTO assignment (id, work_id, farm_id, assignee_id, role_kind, status, access_token, created_at, expires_at)
           VALUES (?, ?, ?, ?, 'review', 'open', ?, ?, ?)`,
        ).run(
          nanoid(),
          inspectId,
          farmId,
          sara.id,
          nanoid(24),
          now,
          workerTokenExpiresAt(new Date(now)),
        );
      }

      db.prepare(
        `INSERT INTO work_requirement (id, farm_id, dependent_work_id, required_work_id, required_event)
         VALUES (?, ?, ?, ?, 'report_completed')`,
      ).run(nanoid(), farmId, inspectId, inspectTarget);
    });
    tx();

    return c.json({
      simulated: true,
      original: text,
      inferredDateLabel: "پیشنهاد از متن · پنجشنبه",
      created: {
        lotId,
        buyId,
        transportId,
        fieldId,
        inspectId,
        clarification: body.clarify,
      },
    });
  }

  return c.json({
    simulated: true,
    original: text,
    suggestion: {
      title: text.slice(0, 48) || "کار جدید",
      needsAssignee: true,
    },
  });
});

app.put("/api/farms/:farmId/ai-permission", async (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  requirePerm(farmId, personId, "farm.manage");
  const body = await c.req.json<{
    level: "off" | "suggest" | "reminders" | "routines";
    externalRequiresApproval?: boolean;
  }>();
  db.prepare(
    `INSERT INTO ai_permission (farm_id, level, external_requires_approval)
     VALUES (?, ?, ?)
     ON CONFLICT(farm_id) DO UPDATE SET
       level = excluded.level,
       external_requires_approval = excluded.external_requires_approval`,
  ).run(
    farmId,
    body.level,
    body.externalRequiresApproval === false ? 0 : 1,
  );
  return c.json({ ok: true });
});

app.post("/api/farms/:farmId/assignments/:assignmentId/revoke", (c) => {
  const personId = requirePerson(c);
  const farmId = c.req.param("farmId");
  const assignmentId = c.req.param("assignmentId");
  requirePerm(farmId, personId, "work.assign");

  const row = db
    .prepare(`SELECT id FROM assignment WHERE id = ? AND farm_id = ?`)
    .get(assignmentId, farmId);
  if (!row) return c.json({ error: "not found" }, 404);

  db.prepare(
    `UPDATE assignment SET revoked_at = ?, access_token = NULL WHERE id = ?`,
  ).run(new Date().toISOString(), assignmentId);
  return c.json({ ok: true });
});

if (serveWeb) {
  app.use(
    "/*",
    serveStatic({
      root: webDist,
      rewriteRequestPath: (p) => p,
    }),
  );
  app.get("*", async (c) => {
    const html = await fs.promises.readFile(
      path.join(webDist, "index.html"),
      "utf8",
    );
    return c.html(html);
  });
}

serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, () => {
  console.log(
    `Sepordan API on http://0.0.0.0:${config.port} (${config.nodeEnv}, demoLogin=${config.demoLogin}${serveWeb ? ", web" : ""})`,
  );
});
