import { nanoid } from "nanoid";
import { config, workerTokenExpiresAt } from "./config.js";
import { db, migrate } from "./db.js";
import { createFarm } from "./farmFactory.js";

migrate();

if (!config.allowSeedReset) {
  console.error(
    "Refusing destructive seed in production. Set ALLOW_SEED_RESET=true to override.",
  );
  process.exit(1);
}

db.exec(`
  DELETE FROM session;
  DELETE FROM notice;
  DELETE FROM ai_permission;
  DELETE FROM hours_decision;
  DELETE FROM review_decision;
  DELETE FROM material_movement;
  DELETE FROM material_lot;
  DELETE FROM work_report;
  DELETE FROM assignment;
  DELETE FROM work_requirement;
  DELETE FROM work;
  DELETE FROM farm_status;
  DELETE FROM invitation;
  DELETE FROM share_terms;
  DELETE FROM membership;
  DELETE FROM role_permission;
  DELETE FROM role;
  DELETE FROM farm;
  DELETE FROM person;
`);

const people = [
  { id: "p-ahmadi", name: "آقای احمدی", phone: "09120000001" },
  { id: "p-sara", name: "سارا", phone: "09120000002" },
  { id: "p-reza", name: "رضا", phone: "09120000003" },
  { id: "p-majid", name: "مجید", phone: "09120000004" },
  { id: "p-neda", name: "ندا", phone: "09120000005" },
];

const insertPerson = db.prepare(
  `INSERT INTO person (id, name, phone) VALUES (@id, @name, @phone)`,
);
for (const person of people) insertPerson.run(person);

const orchardId = createFarm({
  name: "باغ احمدی",
  type: "orchard",
  ownerId: "p-ahmadi",
  managerId: "p-sara",
  adminId: "p-neda",
  revenueA: 50,
  revenueB: 50,
  shareNote: "نصف‌نصف مثل فصل قبل",
});

createFarm({
  name: "شالیزار گیلان",
  type: "rice",
  ownerId: "p-ahmadi",
});

const greenhouseId = createFarm({
  name: "گلخانه رضوی",
  type: "greenhouse",
  ownerId: "p-majid",
});

function roleId(farmId: string, key: string) {
  return (
    db
      .prepare(`SELECT id FROM role WHERE farm_id = ? AND key = ?`)
      .get(farmId, key) as { id: string }
  ).id;
}

function ensureMember(farmId: string, personId: string, key: string) {
  const exists = db
    .prepare(`SELECT 1 FROM membership WHERE farm_id = ? AND person_id = ?`)
    .get(farmId, personId);
  if (exists) {
    db.prepare(
      `UPDATE membership SET role_id = ? WHERE farm_id = ? AND person_id = ?`,
    ).run(roleId(farmId, key), farmId, personId);
    return;
  }
  db.prepare(
    `INSERT INTO membership (id, farm_id, person_id, role_id) VALUES (?, ?, ?, ?)`,
  ).run(nanoid(), farmId, personId, roleId(farmId, key));
}

ensureMember(orchardId, "p-reza", "worker");
ensureMember(greenhouseId, "p-sara", "worker");

// Custom role example on orchard
const sprayLead = nanoid();
db.prepare(
  `INSERT INTO role (id, farm_id, key, name_fa, is_system) VALUES (?, ?, ?, ?, 0)`,
).run(sprayLead, orchardId, "spray_lead", "سرپرست سمپاشی");
for (const permission of ["work.assign", "work.report", "materials.move", "board.read"]) {
  db.prepare(
    `INSERT INTO role_permission (role_id, permission) VALUES (?, ?)`,
  ).run(sprayLead, permission);
}

// Parallel crop-independent works: mowing + irrigation
const now = new Date().toISOString();
const mow1 = nanoid();
const mow2 = nanoid();
const irrig = nanoid();
db.prepare(
  `INSERT INTO work (id, farm_id, title, original_instruction, place_text, due_date, status, created_by, created_at)
   VALUES (?, ?, ?, ?, ?, ?, 'assigned', ?, ?)`,
).run(
  mow1,
  orchardId,
  "علف‌زنی بلوک ۱",
  "پیمانکار بلوک ۱ را علف‌زنی کند.",
  "بلوک ۱",
  null,
  "p-sara",
  now,
);
db.prepare(
  `INSERT INTO work (id, farm_id, title, original_instruction, place_text, due_date, status, created_by, created_at)
   VALUES (?, ?, ?, ?, ?, ?, 'assigned', ?, ?)`,
).run(
  mow2,
  orchardId,
  "علف‌زنی بلوک ۲",
  "پیمانکار بلوک ۲ را علف‌زنی کند.",
  "بلوک ۲",
  null,
  "p-sara",
  now,
);
db.prepare(
  `INSERT INTO work (id, farm_id, title, original_instruction, place_text, due_date, status, created_by, created_at)
   VALUES (?, ?, ?, ?, ?, ?, 'assigned', ?, ?)`,
).run(
  irrig,
  orchardId,
  "تعمیر آبیاری گلخانه",
  "جوخه جداگانه خط آبیاری گلخانه را تعمیر کند.",
  "گلخانه",
  null,
  "p-sara",
  now,
);

ensureMember(orchardId, "p-majid", "worker");

for (const [workId, personId] of [
  [mow1, "p-majid"],
  [mow2, "p-majid"],
  [irrig, "p-reza"],
] as const) {
  db.prepare(
    `INSERT INTO assignment (id, work_id, farm_id, assignee_id, role_kind, status, access_token, created_at, expires_at)
     VALUES (?, ?, ?, ?, 'perform', 'open', ?, ?, ?)`,
  ).run(
    nanoid(),
    workId,
    orchardId,
    personId,
    nanoid(24),
    now,
    workerTokenExpiresAt(new Date(now)),
  );
}

console.log("Seeded full Sepordan demo:");
console.log("- باغ احمدی: owner احمدی, manager سارا, admin ندا, worker رضا");
console.log("- custom role سرپرست سمپاشی");
console.log("- parallel jobs: mowing blocks + irrigation");
console.log("- شالیزار گیلان / گلخانه رضوی (Sara worker)");
