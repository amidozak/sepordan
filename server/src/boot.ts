import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

/** Ensure DB directory exists before migrate/open. */
export function ensureDataDir() {
  const dir = path.dirname(config.dbPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}
