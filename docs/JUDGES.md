# Decision Ledger — notes for judges

Decision Ledger finds the decisions a software team has already made in Confluence pages and Jira
issues. It keeps them in one ledger, each with its source link and a verbatim quote. It flags new
work that contradicts them: in the Jira issue, in Rovo chat, and inside coding agents over MCP.

The whole walk-through takes about 15 minutes.

## What you need

- An Atlassian Cloud site with **Jira and Confluence** where you are a site admin. The app is
  installed in both Jira and Confluence: everything you use is in Jira, and the Confluence
  installation lets it read your Confluence pages. A free developer
  site works: <https://go.atlassian.com/cloud-dev>.
- **Rovo** turned on for that site (Atlassian Administration → Rovo), for step 6.
- One **Jira software project** (Scrum or Kanban). Jira Product Discovery projects do not show issue
  panels, so the app does not offer them. You also need one **Confluence space**. Empty ones are best.
- Optional, for step 7: [Claude Code](https://claude.com/claude-code) or another MCP client.

## 1. Install

1. Open the [**installation link**](https://developer.atlassian.com/console/install/f4b4ad74-84a2-4360-b08f-dd0973bdf627?signature=AYABeIgU2d%2B8JKLQa55qspTLcQsAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBpa%2FHl59Trdr7YCc6QSndawAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDCTmwZHOXPK8WjYWKAIBEIA7nwiSklrPJJhGsJdVYpYa3ocHfI%2BkhJF3Pw%2FiHXvkHCRYE8HB409qFhVodFC49FjXHHszt3zojV6IdmMAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHxP%2FD4MkzKGI%2FlmvXgHHkmAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM3tKsRISjWmfR4q%2BbAgEQgDtHHkEm3x1YS06IBFVa5fPuxM4S9YA0123nA64J3cEMHaB37FYTd%2BJv6b4rq01TsfoLlcY7V7my8lF%2FOwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEARBT3vqtzftUt%2B4AfPWDWiIAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxSAHTenqUkRXuUVtUCARCAO2OuhXmAt%2FBv93nw%2FUh29XzabP3YHKyNI4BEfS%2BayHNxMiQsB6n7YjyIhZra9iE8%2FvT6NlKyYyXh%2BvZqAgAAAAAMAAAQAAAAAAAAAAAAAAAAAIGMMW0zYRCb0gyyCfJd37P%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLDy9GfKzmCU7NK9JKdYRb63DQY1pf5Q2%2BP4Hov9txV0Ovv0%2BorgJayVOzzubreETFaqAXHvbkoVo0vcW3t38KVwtU%3D&product=jira&product=confluence).
2. Click **Get app**, choose your site, tick **both Jira and Confluence**, and click **Install**.
   If it shows "Installation failed", click **Install** again. Without the Confluence installation
   the app cannot read pages, and the admin page shows "The app is not installed on this instance".
3. Approve the requested permissions. The app reads issues, comments and Confluence pages, writes the
   demo content in step 2, and uses the Forge LLM. The LLM runs inside Atlassian, so no content leaves
   Atlassian's platform.

## 2. Load the demo data

1. In Jira, open **Settings (⚙) → Apps → Decision Ledger**. This is the admin page.
2. Under **Scan existing content**, pick your Jira project and your Confluence space.
3. Click **Load demo data**. This creates 4 Confluence pages and 6 Jira issues, links the space to the
   project, and scans them. When the scan result appears, wait about a minute more for the checks.

The demo data covers a Payments Platform team:

| Source | What is decided there |
|---|---|
| *Architecture Decision Log — Payments Platform* (page) | Four Confluence decision items: PostgreSQL, not MongoDB; no Safari for dashboard v1; feature flags removed within 30 days; URL-path API versioning. These are **active** immediately. |
| *Platform sync — meeting notes* (page) | "We will not adopt GraphQL for the public API", written as prose. The AI finds it as a **candidate**. |
| *Payments API guidelines* (page) | RFC 7807 errors and gateway-only rate limits, both **candidates**. "Ideas for later" is not picked up. |
| *Merchant dashboard — browser support update* (page) | Reverses the Safari decision. It becomes a candidate that **replaces** ADR-002. |
| 6 Jira issues | Decisions agreed in comments, plus *Spike: evaluate MongoDB as the event store*, which contradicts ADR-001. |

## 3. Review the ledger

Open your Jira project and click the **Decision Ledger** tab next to Summary, List and Board.

- The active decisions carry links back to the ADR page.
- Candidates wait for a person. Find **"We will not adopt GraphQL…"**, open it and click **Confirm decision**.
  It becomes active. Nothing becomes active without a person, apart from Confluence decision items,
  which already are explicit decisions.
- Open the Safari candidate from the browser-support update. It says **Proposed change** and names
  the ADR-002 decision it replaces. Click **Confirm change**, and ADR-002 moves to *Superseded & rejected*,
  with the new decision in its history.

## 4. See a conflict on an existing issue

Open the issue **Spike: evaluate MongoDB as the event store for the ledger service**. Click the
Decision Ledger icon under the issue title, then **Decisions**.

The panel shows an **open conflict** with "PostgreSQL as the primary datastore", including the ADR
quote and an explanation. **People to loop in** lists the people connected to the ADR page and the
issue, read from the Teamwork Graph. **Not a conflict** and **Accept as change** resolve it.

## 5. Create a contradicting issue

Create an issue in the same project:

- Summary: `Add a GraphQL endpoint for partner reporting`
- Description: `Partners want flexible reporting queries, so we add a GraphQL endpoint next to the REST API.`

After about 30 seconds, reload the issue and open the **Decisions** panel. It shows a conflict with
the GraphQL decision you confirmed in step 3.

Confluence pages are checked too. The app looks at the recently edited pages of every linked space
every five minutes, so a page that states a new decision, or contradicts one, reaches the ledger
within about five minutes of being saved.

## 6. Ask Rovo

Open Rovo chat (the Rovo button in the top bar), choose **Agents → Decision Keeper**, and ask:

- *Why did we drop GraphQL?*
- *Which issues contradict our decisions right now?*
- *Is this OK: "Store ledger events in MongoDB for flexible schemas"?*

Every answer names the decision, its status, the source link and a quote.

## 7. Decision Ledger inside coding agents (MCP)

Decision Ledger exposes its five Rovo actions as tools through a Forge `rovo:mcp` module, so coding
agents such as Claude Code or Cursor can check team decisions before they write code.

| Tool | What it does |
|------|--------------|
| `search-decisions` | Finds decisions matching a question. Active ones come first, then candidates, then superseded ones. Every result has its source link and quote. |
| `get-decision` | Returns one decision, plus the decision it replaced and the one that replaced it. |
| `check-text-for-conflicts` | Checks a plan or change description against active decisions with the Forge LLM. It stores nothing and respects the daily AI limit. |
| `list-open-conflicts` | Lists Jira issues that currently contradict an active decision. |
| `propose-decision` | Records a decision as a candidate. A person confirms it in the ledger. |

Every tool runs as the signed-in user and returns only decisions whose Jira issue or Confluence page
that user can open.

1. A site admin enables the tools. In Atlassian Administration, open the site, then **Connected
   apps → Decision Ledger → Tools → Enable tools**. Until they are enabled, the MCP endpoint answers
   that the app "is not allowed to expose its tools over the external MCP endpoint".
2. Add the server to Claude Code:
   ```bash
   claude mcp add --transport http decision-ledger https://mcp.atlassian.com/forge/f4b4ad74-84a2-4360-b08f-dd0973bdf627
   ```
   Then run `/mcp` in Claude Code, choose `decision-ledger`, and sign in with your Atlassian account.
   Pick the site where you installed the app.
3. Open a repository with [`demo/claude-code/CLAUDE.md`](../demo/claude-code/CLAUDE.md) and ask, for
   example: *"Add a MongoDB-backed event store for the ledger service."* The agent calls
   `check-text-for-conflicts`. It finds the active decision "PostgreSQL as primary datastore" from the
   Architecture Decision Log, quotes it with its link, and asks before writing any code.

## Limits and settings

- **AI usage.** The admin page shows the AI calls made today and has a daily limit (default 200).
  Loading the demo data uses about 20 calls. When the limit is reached, new content waits for the
  next day's scan, and Rovo tells the user that the limit is reached.
- **Confluence pages.** Every five minutes the app reads the 10 most recently edited pages of each
  space linked to a project (admin page → *Space → project links*). A page is analysed once per version, so
  unchanged pages cost no AI call. **Scan existing content** covers older pages.
- **Turning it off.** *Scan new and edited issues and pages automatically* switches off every AI
  call.
- **Comments on issues.** *Post a comment on issues that contradict a decision* is off by default.
  The panel shows conflicts either way.
- **Permissions.** Panels, the ledger, Rovo and MCP show a decision only to users who can open the
  issue or page it came from.

## Bonus categories

| Category | Where |
|---|---|
| Rovo | `rovo:agent` *Decision Keeper* with five actions (step 6). |
| MCP | `rovo:mcp` server exposing the same five actions (step 7). |
| Teamwork Graph | *People to loop in* on conflicts, from the curated `confluencePageContributors`, `confluencePageOwners` and `jiraWorkItemComments` queries (step 4). |
| Runs on Atlassian | Forge functions, Forge SQL, Forge LLM and Forge queues only, with no external egress. |
