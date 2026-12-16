import { randomBytes } from "node:crypto";
import { db, digest } from "./store.mjs";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) throw new Error("Supply a waitlisted email address");
const token = randomBytes(32).toString("base64url");
const result = db
  .prepare("UPDATE applicants SET token=?, expires=unixepoch()+604800 WHERE email=?")
  .run(digest(token), email);
if (!result.changes) throw new Error("Email is missing from the waitlist");
console.log(token);
