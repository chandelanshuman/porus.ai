import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";

const directory = process.env.PORUS_DATA_DIR || join(homedir(), ".porus-beta");
mkdirSync(directory, { recursive: true, mode: 0o700 });
export const db = new DatabaseSync(join(directory, "beta.sqlite"));
db.exec(`
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS applicants (
    email TEXT PRIMARY KEY, purpose TEXT NOT NULL, minutes INTEGER NOT NULL,
    joined TEXT DEFAULT CURRENT_TIMESTAMP, token TEXT UNIQUE, expires INTEGER
  );
  CREATE TABLE IF NOT EXISTS requests (
    email TEXT REFERENCES applicants(email), minutes INTEGER, amount INTEGER,
    created TEXT DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(email, minutes, amount)
  );
`);

export function digest(token) {
  return createHash("sha256").update(token).digest("hex");
}
