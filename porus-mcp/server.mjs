import express from "express";
import { z } from "zod";
import { createConnector, estimate, minutes } from "./connector.mjs";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { db } from "./store.mjs";

const app = express();
const remoteHost = process.env.PORUS_MCP_HOST;
const port = remoteHost ? 4195 : 4194;
if (remoteHost && !/^[a-z0-9.-]+$/.test(remoteHost)) throw new Error("Invalid MCP hostname");
const application = z.object({
  email: z.string().trim().email().max(254).toLowerCase(),
  minutes,
  purpose: z.enum(["Education", "Creator", "Marketing", "Production", "Other"]),
  consent: z.literal(true),
});

app.use((req, res, next) => {
  if (remoteHost) {
    if (req.hostname !== remoteHost || req.path !== "/mcp") return res.sendStatus(404);
    if (req.headers.origin && !["https://claude.ai", "https://" + remoteHost].includes(req.headers.origin)) {
      return res.sendStatus(403);
    }
  } else if (!["127.0.0.1", "localhost"].includes(req.hostname)) {
    return res.sendStatus(403);
  }
  if (
    !remoteHost && req.headers.origin &&
    !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.origin)
  ) {
    return res.sendStatus(403);
  }
  res.set("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "16kb" }));
app.get("/api/beta/quote", (req, res) => {
  const duration = minutes.safeParse(Number(req.query.minutes));
  if (!duration.success) return res.sendStatus(400);
  res.json(estimate(duration.data));
});
app.post("/api/beta/waitlist", (req, res) => {
  const result = application.safeParse(req.body);
  if (!result.success) return res.sendStatus(400);
  const { email, purpose, minutes } = result.data;
  db.prepare(
    "INSERT INTO applicants(email,purpose,minutes) VALUES(?,?,?) ON CONFLICT(email) DO NOTHING",
  ).run(email, purpose, minutes);
  res.json({ registered: true });
});

app.post("/mcp", async (req, res) => {
  const token = req.headers.authorization?.match(/^Bearer ([\w-]{43})$/)?.[1];
  const server = createConnector(token);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  res.on("close", () => server.close());
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.all("/mcp", (req, res) => res.set("Allow", "POST").sendStatus(405));
app.listen(port, "127.0.0.1", () =>
  console.log(`Porus MCP listening on 127.0.0.1:${port}/mcp`),
);
