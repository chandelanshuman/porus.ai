import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createConnector } from "./connector.mjs";

await createConnector(process.env.PORUS_INVITE_TOKEN).connect(new StdioServerTransport());
