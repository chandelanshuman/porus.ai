# Porus Revoice for Claude

Checkpoint from 16 December 2026 on `feature/claude-revoice-beta`.

**Resume here:** Run the local services, verify a quote, then connect Claude Web to a fresh HTTPS endpoint. The previous Cloudflare Quick Tunnel was temporary. Claude Code reported Connected on the development Mac. MCP clients verified both local stdio and remote HTTPS. A signed-in Claude Web conversation and a Desktop restart still need verification.

## Run locally

Use Node 26 (tested with 26.7.0, including built-in SQLite). From the repository root, run these in terminal one.

```sh
git switch feature/claude-revoice-beta
npm ci
npm ci --prefix porus-mcp
npm --prefix porus-mcp start
```

In terminal two, start the site.

```sh
npm run dev -- --host 127.0.0.1 --port 4193 --strictPort
```

Open [the beta page](http://127.0.0.1:4193/claude/). Switch English and Hindi playback, change the duration and submit a test signup. Ten minutes should display ₹1,490 and twelve minutes ₹1,788. The provisional rate is ₹149 per whole minute, with a range of 1–600. The form saves locally. Invitations and follow-up emails are manual.

Vite proxies `/api/beta` to the local service on port 4194. The same service provides `http://127.0.0.1:4194/mcp`. If a port is in use, check for an existing process before starting a second copy.

## Connect Claude

- **Claude Code** — Run `claude mcp get porus-revoice` from the repository root. On a new checkout register it with the command below. The local registration is specific to the checkout path.
- **Claude Desktop** — The development Mac already has a local entry. Fully quit and reopen Desktop. On another machine configure a stdio server named `porus-revoice` with the absolute Node executable as its command and the absolute path to `porus-mcp/desktop.mjs` as its single argument.

```sh
claude mcp add --scope local --transport stdio porus-revoice -- "$(command -v node)" "$PWD/porus-mcp/desktop.mjs"
```

For a temporary web test, run this in a separate terminal with cloudflared installed.

```sh
cloudflared tunnel --no-autoupdate --protocol http2 --url http://127.0.0.1:4195
```

Copy the generated hostname without the scheme or path. Substitute it below and run from the repository root in another terminal.

```sh
PORUS_MCP_HOST=replace-with-generated-host.trycloudflare.com node porus-mcp/server.mjs
```

In [Claude Connectors](https://claude.ai/settings/connectors), add a custom web connector at `https://<generated-host>/mcp`. Choose **No sign-in** to test languages and estimates. Ask “Use Porus Revoice to quote a 10-minute English video in Hindi.” Confirm the tool ran and returned INR 1490. Stop both temporary processes after testing. A new tunnel requires updating the URL in Claude.

## Access and data

- `porus-mcp/connector.mjs` shares the quote logic between the site and the two MCP transports. Public tools are `get_supported_languages` and `get_dubbing_quote`.
- `request_quote_review` queues a free manual review for an invited account. Repeating the same email, duration and amount produces one record. It does not create a paid order.
- After a signup, run `npm --prefix porus-mcp run invite -- person@example.com` with the registered email. The printed secret expires in seven days. Reissuing it invalidates the previous one. Use Claude's API key setting with **Authorization: Bearer** or supply `PORUS_INVITE_TOKEN` privately to the stdio process. Keep secrets out of chat, Git and logs.
- The database defaults to `~/.porus-beta/beta.sqlite`. Set `PORUS_DATA_DIR` consistently for all services and the invite command if moving it. The database contains private applicant and review data and must stay outside the web root. Machine-specific registrations, secrets and customer records are excluded from Git.

## Before public launch

1. Provision a stable HTTPS hostname and persistent storage. The remote process binds loopback port 4195 behind a proxy, checks the hostname and exposes only `/mcp`. Add rate limits and monitoring. Verify a real Claude conversation with both public and invited access.
2. Implement OAuth for account-based access. Current authentication uses invitation tokens. Test expiry, revocation and account isolation.
3. Host the waitlist and quote API separately with an explicit production origin policy. Set `VITE_BETA_API` to its API base at build time or proxy the same-origin path. GitHub Pages serves static files only. Pushing to main triggers the Pages workflow.
4. Confirm pricing, retention and consent before accepting orders. Uploads, payments, automated dubbing, delivery and email notifications remain future work. The videos are prerecorded.

## Verification

Run `npm run lint`, `npm test` and `npm run build` at the root. The existing site tests do not cover the MCP service. Repeat the connector checks above, verify unauthenticated review is rejected and confirm the remote waitlist path returns 404.

This checkpoint also includes the homepage scroll fix in `index.html`. Reloading the plain homepage after scrolling should return to the hero. Direct links such as `/#mission` should open their target.
