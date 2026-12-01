import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { nanoid } from "nanoid";
import { FARM_TYPES, db, migrate, type FarmType } from "./db.js";
import {
  createFarm,
  getMembership,
  personHasPermission,
} from "./farmFactory.js";

migrate();

const app = new Hono();
app.use(
  "*",
  cors({
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
    allowHeaders: ["Content-Type", "X-Person-Id", "X-Farm-Id"],
  }),
);

app.get("/api/health", (c) => c.json({ ok: true, product: "sepordan" }));

app.get("/api/people", (c) => {
  const people = db.prepare(`SELECT id, name, phone FROM person ORDER BY name`).all();
  return c.json({ people });
});

app.get("/api/farms", (c) => {
  const personId = c.req.header("X-Person-Id");
  if (!personId) return c.json({ error: "X-Person-Id required" }, 400);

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
  const personId = c.req.header("X-Person-Id");
  if (!personId) return c.json({ error: "X-Person-Id required" }, 400);

  const body = await c.req.json<{
    name: string;
    type: FarmType;
    managerId?: string | null;
    revenueA?: number;
    revenueB?: number;
    costA?: number;
    costB?: number;
    shareNote?: string | null;
  }>();

  if (!body.name?.trim()) return c.json({ error: "name required" }, 400);
  if (!FARM_TYPES.includes(body.type)) {
    return c.json({ error: "invalid farm type" }, 400);
  }

  const farmId = createFarm({
    name: body.name.trim(),
    type: body.type,
    ownerId: personId,
    managerId: body.managerId,
    revenueA: body.revenueA,
    revenueB: body.revenueB,
    costA: body.costA,
    costB: body.costB,
    shareNote: body.shareNote,
  });

  return c.json({ id: farmId }, 201);
});

app.get("/api/farms/:farmId", (c) => {
  const personId = c.req.header("X-Person-Id");
  const farmId = c.req.param("farmId");
  if (!personId) return c.json({ error: "X-Person-Id required" }, 400);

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
      `SELECT m.id, p.id as person_id, p.name, r.key as role_key, r.name_fa as role_name_fa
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
  const permissions = personHasPermission;

  return c.json({
    farm,
    membership,
    share,
    members,
    roles,
    canAssign: permissions(farmId, personId, "work.assign"),
    canManageFarm: permissions(farmId, personId, "farm.manage"),
    canManageRoles: permissions(farmId, personId, "roles.manage"),
  });
});

app.get("/api/farms/:farmId/board", (c) => {
  const personId = c.req.header("X-Person-Id");
  const farmId = c.req.param("farmId");
  if (!personId) return c.json({ error: "X-Person-Id required" }, 400);
  if (!personHasPermission(farmId, personId, "board.read")) {
    return c.json({ error: "forbidden" }, 403);
  }

  const works = db
    .prepare(
      `SELECT w.*,
              a.id as assignment_id, a.status as assignment_status,
              a.access_token, a.assignee_id,
              p.name as assignee_name
       FROM work w
       LEFT JOIN assignment a ON a.work_id = w.id AND a.role_kind = 'perform'
       LEFT JOIN person p ON p.id = a.assignee_id
       WHERE w.farm_id = ?
       ORDER BY w.created_at DESC`,
    )
    .all(farmId) as Array<Record<string, unknown>>;

  const latestStmt = db.prepare(
    `SELECT wr.id, wr.outcome, wr.note, wr.hours, wr.created_at, rp.name as reporter_name
     FROM work_report wr
     JOIN person rp ON rp.id = wr.reporter_id
     WHERE wr.work_id = ?
     ORDER BY wr.created_at DESC
     LIMIT 1`,
  );

  const enriched = works.map((row) => ({
    ...row,
    latest_report: latestStmt.get(row.id) || null,
  }));

  return c.json({ works: enriched });
});

app.get("/api/farms/:farmId/people", (c) => {
  const personId = c.req.header("X-Person-Id");
  const farmId = c.req.param("farmId");
  if (!personId) return c.json({ error: "X-Person-Id required" }, 400);
  if (!getMembership(farmId, personId)) return c.json({ error: "forbidden" }, 403);

  const people = db
    .prepare(
      `SELECT p.id, p.name, r.name_fa as role_name_fa, r.key as role_key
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
  const personId = c.req.header("X-Person-Id");
  const farmId = c.req.param("farmId");
  if (!personId) return c.json({ error: "X-Person-Id required" }, 400);
  if (!personHasPermission(farmId, personId, "work.assign")) {
    return c.json({ error: "forbidden" }, 403);
  }

  const body = await c.req.json<{
    title: string;
    originalInstruction?: string;
    placeText?: string;
    dueDate?: string;
    assigneeId: string;
  }>();

  if (!body.title?.trim() || !body.assigneeId) {
    return c.json({ error: "title and assigneeId required" }, 400);
  }

  const assignee = getMembership(farmId, body.assigneeId);
  if (!assignee) return c.json({ error: "assignee not on farm" }, 400);

  const workId = nanoid();
  const assignmentId = nanoid();
  const token = nanoid(24);
  const now = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare(
      `INSERT INTO work (
        id, farm_id, title, original_instruction, place_text, due_date,
        status, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'assigned', ?, ?)`,
    ).run(
      workId,
      farmId,
      body.title.trim(),
      body.originalInstruction?.trim() || body.title.trim(),
      body.placeText?.trim() || null,
      body.dueDate || null,
      personId,
      now,
    );

    db.prepare(
      `INSERT INTO assignment (
        id, work_id, farm_id, assignee_id, role_kind, status, access_token, created_at
      ) VALUES (?, ?, ?, ?, 'perform', 'open', ?, ?)`,
    ).run(assignmentId, workId, farmId, body.assigneeId, token, now);
  });
  tx();

  return c.json(
    {
      workId,
      assignmentId,
      accessToken: token,
      workerPath: `/w/${token}`,
    },
    201,
  );
});

app.get("/api/worker/:token", (c) => {
  const token = c.req.param("token");
  const row = db
    .prepare(
      `SELECT a.id as assignment_id, a.status as assignment_status, a.assignee_id,
              w.id as work_id, w.title, w.original_instruction, w.place_text, w.due_date, w.status as work_status,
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

  const latest_report = db
    .prepare(
      `SELECT outcome, note, hours, created_at
       FROM work_report
       WHERE assignment_id = ?
       ORDER BY created_at DESC
       LIMIT 1`,
    )
    .get(row.assignment_id);

  return c.json({ ...row, latest_report: latest_report || null });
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

  const assignment = db
    .prepare(
      `SELECT a.*, w.status as work_status
       FROM assignment a
       JOIN work w ON w.id = a.work_id
       WHERE a.access_token = ?`,
    )
    .get(token) as
    | {
        id: string;
        work_id: string;
        farm_id: string;
        assignee_id: string;
        status: string;
      }
    | undefined;

  if (!assignment) return c.json({ error: "not found" }, 404);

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
      return c.json({ report: existing, deduped: true });
    }
    throw err;
  }

  return c.json({ reportId, clientEventId, deduped: false }, 201);
});

app.get("/api/sample-jobs", (c) => {
  return c.json({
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
  });
});

const port = Number(process.env.PORT || 8787);
serve({ fetch: app.fetch, port }, () => {
  console.log(`Sepordan API on http://localhost:${port}`);
});
