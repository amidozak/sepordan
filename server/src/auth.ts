import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { nanoid } from "nanoid";
import { config, sessionExpiresAt } from "./config.js";
import { db } from "./db.js";

export type SessionPerson = { id: string; name: string; phone: string | null };

export function createSession(personId: string) {
  const id = nanoid(48);
  const now = new Date().toISOString();
  const expiresAt = sessionExpiresAt();
  db.prepare(
    `INSERT INTO session (id, person_id, created_at, expires_at, last_seen_at)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(id, personId, now, expiresAt, now);
  return { id, expiresAt };
}

export function destroySession(sessionId: string) {
  db.prepare(`DELETE FROM session WHERE id = ?`).run(sessionId);
}

export function destroyPersonSessions(personId: string) {
  db.prepare(`DELETE FROM session WHERE person_id = ?`).run(personId);
}

export function resolveSession(sessionId: string | undefined): SessionPerson | null {
  if (!sessionId) return null;
  const row = db
    .prepare(
      `SELECT s.id as session_id, s.expires_at, p.id, p.name, p.phone
       FROM session s JOIN person p ON p.id = s.person_id
       WHERE s.id = ?`,
    )
    .get(sessionId) as
    | {
        session_id: string;
        expires_at: string;
        id: string;
        name: string;
        phone: string | null;
      }
    | undefined;
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    destroySession(row.session_id);
    return null;
  }
  db.prepare(`UPDATE session SET last_seen_at = ? WHERE id = ?`).run(
    new Date().toISOString(),
    row.session_id,
  );
  return { id: row.id, name: row.name, phone: row.phone };
}

export function readSessionId(c: Context) {
  return getCookie(c, config.cookieName);
}

export function attachSessionCookie(c: Context, sessionId: string, expiresAt: string) {
  setCookie(c, config.cookieName, sessionId, {
    httpOnly: true,
    path: "/",
    sameSite: "Lax",
    secure: config.cookieSecure,
    expires: new Date(expiresAt),
  });
}

export function clearSessionCookie(c: Context) {
  deleteCookie(c, config.cookieName, { path: "/" });
}

export function issueSession(c: Context, personId: string) {
  const session = createSession(personId);
  attachSessionCookie(c, session.id, session.expiresAt);
  return session;
}

export function getSessionPerson(c: Context): SessionPerson | null {
  return resolveSession(readSessionId(c));
}
