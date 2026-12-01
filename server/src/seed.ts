import { nanoid } from "nanoid";
import { db, migrate } from "./db.js";
import { createFarm } from "./farmFactory.js";

migrate();

db.exec(`
  DELETE FROM work_report;
  DELETE FROM assignment;
  DELETE FROM work;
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
];

const insertPerson = db.prepare(
  `INSERT INTO person (id, name, phone) VALUES (@id, @name, @phone)`,
);
for (const person of people) {
  insertPerson.run(person);
}

const orchardId = createFarm({
  name: "باغ احمدی",
  type: "orchard",
  ownerId: "p-ahmadi",
  managerId: "p-sara",
  revenueA: 50,
  revenueB: 50,
  costA: 50,
  costB: 50,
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

const orchardWorker = db
  .prepare(`SELECT id FROM role WHERE farm_id = ? AND key = 'worker'`)
  .get(orchardId) as { id: string };

db.prepare(
  `INSERT INTO membership (id, farm_id, person_id, role_id) VALUES (?, ?, ?, ?)`,
).run(nanoid(), orchardId, "p-reza", orchardWorker.id);

const greenhouseWorker = db
  .prepare(`SELECT id FROM role WHERE farm_id = ? AND key = 'worker'`)
  .get(greenhouseId) as { id: string };

db.prepare(
  `INSERT INTO membership (id, farm_id, person_id, role_id) VALUES (?, ?, ?, ?)`,
).run(nanoid(), greenhouseId, "p-sara", greenhouseWorker.id);

console.log("Seeded Sepordan demo data:");
console.log("- باغ احمدی (orchard) owner احمدی, manager سارا, worker رضا, share 50/50");
console.log("- شالیزار گیلان (rice) owner احمدی");
console.log("- گلخانه رضوی (greenhouse) owner مجید, worker سارا");
