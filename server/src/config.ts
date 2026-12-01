import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const nodeEnv = process.env.NODE_ENV || "development";
const isProd = nodeEnv === "production";

function boolEnv(name: string, fallback: boolean) {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw === "1" || raw.toLowerCase() === "true";
}

function listEnv(name: string, fallback: string[]) {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  return raw.split(",").map((s) => s.trim()).filter(Boolean);
}

const defaultDbPath = path.join(__dirname, "..", "data", "sepordan.sqlite");

export const config = {
  nodeEnv,
  isProd,
  port: Number(process.env.PORT || 8787),
  dbPath: process.env.DB_PATH || defaultDbPath,
  corsOrigins: listEnv("CORS_ORIGINS", [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
  ]),
  /** Demo account switcher / passwordless person login. Off by default in production. */
  demoLogin: boolEnv("DEMO_LOGIN", !isProd),
  sessionTtlDays: Number(process.env.SESSION_TTL_DAYS || 30),
  workerTokenTtlDays: Number(process.env.WORKER_TOKEN_TTL_DAYS || 90),
  cookieSecure: boolEnv("COOKIE_SECURE", isProd),
  cookieName: "sepordan_session",
  allowSeedReset: boolEnv("ALLOW_SEED_RESET", !isProd),
};

export function workerTokenExpiresAt(from = new Date()) {
  const d = new Date(from);
  d.setUTCDate(d.getUTCDate() + config.workerTokenTtlDays);
  return d.toISOString();
}

export function sessionExpiresAt(from = new Date()) {
  const d = new Date(from);
  d.setUTCDate(d.getUTCDate() + config.sessionTtlDays);
  return d.toISOString();
}
