import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { db, digest } from "./store.mjs";

export const minutes = z.number().int().min(1).max(600);
const rate = 149;
export function estimate(duration) {
  return { minutes: duration, rate, total: duration * rate, currency: "INR", provisional: true };
}

function message(text, isError = false) {
  return { content: [{ type: "text", text }], isError };
}

export function createConnector(token) {
  const server = new McpServer({ name: "porus-revoice", version: "0.1.0" });
  server.registerTool(
    "get_supported_languages",
    {
      description: "List source and target languages for the Revoice beta.",
      annotations: { readOnlyHint: true },
    },
    () => message("English to Hindi"),
  );
  server.registerTool(
    "get_dubbing_quote",
    {
      description:
        "Estimate the provisional INR price for English to Hindi dubbing, in whole minutes.",
      inputSchema: { minutes },
      annotations: { readOnlyHint: true },
    },
    (input) => message(JSON.stringify(estimate(input.minutes))),
  );
  server.registerTool(
    "request_quote_review",
    {
      description:
        "Ask Porus to review an English to Hindi estimate for the invited account. Free, no purchase.",
      inputSchema: { minutes },
      annotations: { destructiveHint: false, idempotentHint: true },
    },
    (input) => {
      const member = token && db
        .prepare("SELECT email FROM applicants WHERE token=? AND expires>unixepoch()")
        .get(digest(token));
      if (!member) return message("A valid beta invitation is required for review.", true);
      const quote = estimate(input.minutes);
      db.prepare(
        "INSERT INTO requests(email,minutes,amount) VALUES(?,?,?) ON CONFLICT DO NOTHING",
      ).run(member.email, quote.minutes, quote.total);
      return message("Quote queued for manual review. No payment taken.");
    },
  );
  return server;
}
