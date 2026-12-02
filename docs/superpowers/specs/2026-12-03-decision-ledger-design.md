# Decision Ledger — design

Date: 2026-12-03 · Status: draft for approval · Target: Atlassian Codegeist 2026

## 1. Intent and why

Teams decide things in Jira comments, Confluence pages and meetings. Months later nobody remembers what was decided or why, so the same debates get reopened and new work quietly contradicts earlier agreements.

Decision Ledger is a Forge app that turns those scattered decisions into a confirmed, searchable ledger, and warns people when new work contradicts a decision that still stands. It answers "what did we already decide, and why?" in Jira, Confluence, Rovo chat, and inside coding agents (Claude Code / Cursor) via MCP.

The hackathon theme is "Build with context. Ship with confidence", and its brief names "what's already been decided" explicitly; this app is a direct answer to it.

### Hackathon constraints that shape everything
- Deadline: **2026-12-23 01:00 GMT+5** (2026-12-22 20:00 UTC). Today is 2026-12-03, so about 19 days.
- Must be a Forge app integrating Atlassian products. Judges install it from an installation link and test it themselves.
- Submission needs: installation link + test instructions, public YouTube video **under 5 minutes**, category + bonus claims, a technical explanation.
- Judging: 5 criteria × 20% — technological implementation (not a shallow wrapper / hardcoded path), design (complete product), potential impact, innovation, presentation.
- **Category: Apps for Software Teams.**
- **Bonus prizes targeted:** Rovo agents, Atlassian MCP, Teamwork Graph, Marketplace (submitted for listing).

## 2. Goals, non-goals, anti-goals

**Goals**
1. Capture decisions from Confluence (native Decision items, Decision log pages, and implicit decisions in page text) and Jira (issue descriptions and comments).
2. Human-in-the-loop: LLM-found decisions are *candidates* until a person confirms them. Native Confluence Decision items are auto-confirmed (a human already marked them).
3. Detect contradictions between new/updated Jira issues or Confluence pages and **confirmed, active** decisions, and surface them where the work happens.
4. Answer questions about decisions through a Rovo agent and through an MCP server usable from Claude Code.
5. Push confirmed decisions into Teamwork Graph and use the graph to find who should see a warning.
6. Be installable and demo-able by a judge on a clean site in minutes (seeded demo data or a one-click "scan this space/project").

**Non-goals**
- Meeting transcripts, Slack, email or any non-Atlassian source.
- Assignable agents via `rovo:agentConnector` (needs an externally hosted A2A agent; out of scope).
- Bitbucket integration.
- Multi-language extraction beyond English for the demo (works best effort on other languages).

**Anti-goals (failure even if it "works")**
- Noisy ledger: every "let's try X" becomes a decision. Precision beats recall.
- Warning spam: a contradiction warning on every issue. Warnings must be rare, specific, quoted and dismissible.
- Opaque claims: any decision or warning without a link to its exact source.
- A demo that only works on a hardcoded path (judged explicitly).

## 3. Constraints and platform facts (verified 2026-12-03 from developer.atlassian.com)

- **Rovo agent:** `rovo:agent` module with `actions` (`action` modules backed by Forge functions). Agents cannot be invoked programmatically from Forge backend code; only opened from UI via `@forge/bridge` `rovo.open(...)`.
- **MCP:** `rovo:mcp` module (Preview) exposes up to 50 `action` keys as tools. Endpoint `https://mcp.atlassian.com/forge/<appId>`, OAuth 2.1, site admin must enable the app's tools. From 2027-01-05 apps with `rovo:mcp` must also define `app.rovo` metadata — add it now.
- **Teamwork Graph write:** only via `graph:connector` module + `@forge/teamwork-graph` (`setObjects`), into predefined object types (e.g. `atlassian:document`); custom object types not confirmed. App must be installed in Jira. Status "under active development".
- **Teamwork Graph read:** GraphQL via `requestTeamworkGraph` (Preview); curated or persisted queries only for new apps; missing scopes return empty results silently.
- **Events:** `avi:jira:created:issue`, `avi:jira:updated:issue`, `avi:confluence:created:page`, `avi:confluence:updated:page` via `trigger` module.
- **Forge LLM:** `@forge/llm`; paid per use, opt-in, no hackathon credits. Limits 100 req/min, 500K tokens/min. The user has agreed to pay. Gives "Runs on Atlassian" eligibility.
- **Storage:** Forge SQL, Custom Entity Store, KVS available.
- Local machine: Node 24, npm 11, Git present; **Forge CLI not yet installed**; no Atlassian dev site confirmed yet.

## 4. Approaches considered

Where the intelligence runs (Rovo cannot be called from backend code):

| | Approach | Trade-off |
|---|---|---|
| A | On-demand only: reasoning happens in Rovo chat / MCP client | Free LLM, simplest; no "it noticed by itself" moment |
| B | Fully automatic: Forge LLM does extraction, contradiction checks and Q&A | Strongest automation; highest cost and most code |
| **C (chosen)** | **Hybrid: Forge LLM for automatic extraction + contradiction checks on events; Rovo + MCP for Q&A** | Automation where it matters for the demo, free reasoning for chat. Chosen by the user. |

Confirmation model: **candidates require human confirmation** (chosen by the user) vs auto-accept with confidence scores (rejected: noise erodes trust).

## 5. Design

### 5.1 Data model (Forge SQL)

`decisions`
- `id`, `title` (one line), `statement` (the decision itself), `rationale` (why, may be empty), `status` (`candidate` | `active` | `superseded` | `rejected`)
- `source_type` (`confluence_decision_item` | `confluence_page` | `jira_issue` | `jira_comment` | `manual`), `source_id`, `source_url`, `source_excerpt` (exact quoted text)
- `scope_project_key` / `scope_space_key`, `tags` (short topic labels from LLM)
- `decided_by` (accountId, when known), `decided_at`, `confirmed_by`, `confirmed_at`
- `superseded_by` (decision id), `confidence` (LLM score, for candidates)

`conflicts`
- `id`, `decision_id`, `target_type` (`jira_issue` | `confluence_page`), `target_id`, `explanation`, `target_excerpt`, `status` (`open` | `dismissed` | `accepted_as_change`), `created_at`, `resolved_by`

`processed_sources` — content hash per source to skip unchanged re-processing and control LLM cost.

### 5.2 Pipelines

**Extraction (event-driven + bulk scan)**
1. Trigger fires on Jira issue / Confluence page create/update (or user runs "Scan project/space" from the admin page).
2. Skip if content hash unchanged.
3. Confluence native Decision items → parsed deterministically → stored `active` (auto-confirmed).
4. Other text → Forge LLM with a strict extraction prompt returning JSON (`statement`, `rationale`, `excerpt`, `confidence`). Only explicit, settled decisions; exploratory language rejected. Candidates below a confidence threshold discarded.
5. Dedupe against existing decisions (LLM compares with nearest decisions by tags/project).
6. Store as `candidate`.

**Contradiction check (event-driven)**
1. On issue/page create/update, select confirmed `active` decisions in the same project/space plus linked ones (pre-filter by tags/keywords to keep prompts small).
2. Forge LLM judges each potential conflict; must quote both sides. Only high-confidence conflicts become `conflicts` rows.
3. Surface in the issue panel / page byline; optionally post one comment (configurable, default off to avoid spam).

**Teamwork Graph**
- On confirm: `setObjects` an `atlassian:document`-type object for the decision, with links to source issue/page.
- When a conflict is created: read graph (curated query) to find people connected to the decision's source and the conflicting work; list them in the warning as "people to loop in".
- If TWG write proves unavailable on the dev site, fall back to read-only TWG use (still qualifies for "consumes data from the TWG API").

### 5.3 Surfaces

- **Jira issue panel** (`jira:issuePanel`): open conflicts for this issue (quote, link, [Open source] [Not a conflict]); candidate decisions found in this issue ([Confirm] [Reject] [Edit]).
- **Confluence byline / content action** on pages: same pattern for pages.
- **Ledger page** (`jira:projectPage` and/or a Confluence global/space page): list, search, filter by status/author/tag; candidates queue; decision detail with source quote, history, supersede action.
- **Admin page:** scan a project/space, toggle auto-comment, view LLM usage counters, seed demo data.
- **Rovo agent "Decision Keeper"** (`rovo:agent`) with actions: `searchDecisions`, `getDecision`, `checkTextForConflicts`, `proposeDecision` (creates a candidate), `listOpenConflicts`.
- **MCP** (`rovo:mcp`) exposing the same actions as tools, so Claude Code can ask "does this change contradict a team decision?" before writing code.
- UI built with Forge UI Kit.

### 5.4 Demo scenario (drives the video and the judge instructions)
1. Confluence space with an architecture decision log and a few meeting-notes pages; Jira project with history. Scan → ledger fills; native Decision items auto-confirmed; a few candidates confirmed in one click.
2. Create a Jira issue "Add GraphQL endpoint for reports" → panel warns: contradicts "We are not adopting GraphQL (12 Oct, ACME-142)", quotes both, lists people to loop in from Teamwork Graph.
3. Ask Rovo "why did we drop GraphQL?" → answer with rationale and link.
4. In Claude Code via MCP: "add a GraphQL resolver" → agent checks the ledger and flags the decision before coding.
5. Mark a decision superseded → warnings stop.

Judges get an admin "Load demo data" button so they can reproduce this on their own site.

## 6. Decided by the user
- Idea: Decision Ledger (idea #1).
- Approach C (hybrid); willing to pay for Forge LLM.
- Human confirmation of LLM-found decisions.

- Solo developer working with Claude Code (2026-12-03).
- No dev site or Forge LLM enablement yet; both to be set up as the first step.

## 6a. Budget and cost controls (Claude's call, user may change)
- Spending cap target: **~$50 total** for Forge LLM through the hackathon (estimate, not verified against Forge LLM pricing — check the pricing page during setup).
- Rough expectation: extraction with a small model costs well under 1 cent per document; development ~$10–20; each judge install running the demo scan ~$0.5.
- Controls: per-install daily quota of LLM calls (default 200), bulk scan limited to 50 pages/issues per run, content-hash skipping, admin kill switch that disables automatic LLM calls (Rovo/MCP keep working on confirmed data).

## 7. Calls made by Claude (correct if wrong)
- Category Apps for Software Teams; bonuses Rovo, MCP, TWG, Marketplace; skip Assignable agents.
- Forge SQL for storage; UI Kit for UI.
- Native Confluence Decision items auto-confirmed.
- Contradiction comments in Jira off by default; panel warnings on.
- English-first prompts and demo.
- **Permissions:** a decision is visible (ledger, Rovo, MCP, "people to loop in") only to users who can view its source; checked per request via `asUser()` calls against the source, with a short-lived cache. Anyone who can view the source may confirm, reject or supersede (no extra roles for the hackathon); every action records who did it.
- **Demo data:** "Load demo data" creates real Confluence pages (with native Decision items) and Jira issues in a project/space the judge picks or the app creates, then runs the normal scan. No direct inserts into the ledger, so judges exercise the real pipeline.
- **Scope of contradiction checks:** the candidate pool is site-wide active decisions the author can view, narrowed by tag/keyword pre-filter (top N) before the LLM; an optional admin mapping space ↔ project boosts relevance. Spaces and projects are not required to share keys.
- **Lifecycle:** "Accepted as change" on a conflict closes it and opens a pre-filled candidate that, once confirmed, supersedes the old decision. When new content explicitly reverses an active decision, the app proposes a "supersede?" candidate instead of raising a conflict warning.

## 8. Left to the builder
- Exact prompts, thresholds, pre-filtering strategy and model choice (Haiku vs Sonnet per step, cost-driven).
- Exact Forge module keys for pages/panels, scopes, and the curated TWG queries.
- Schema details, indexes, migrations.
- Visual details within UI Kit.
- Test strategy (unit tests for parsing/dedupe/prompt-output validation; manual E2E on dev site).

## 9. Risks
- **TWG write API immaturity** → fallback to read-only TWG.
- **`rovo:mcp` Preview + admin enablement** → document enablement steps for judges; record the MCP scene early.
- **LLM false positives** → confirmation gate, quotes required, conservative thresholds.
- **Forge LLM cost/limits** → content-hash skipping, pre-filtering, small models for extraction.
- **Marketplace listing prep** (privacy policy, support link, listing assets) → start by ~Dec 18.
- **Time** (~19 days, solo + Claude Code) → build order: setup (dev site, Forge CLI, Forge LLM) → extraction + ledger + confirm → contradiction panel → Rovo agent → MCP → TWG → Marketplace → video. Pre-agreed cuts if behind schedule, in this order: Confluence ledger page (keep Jira one only), TWG write (keep read), auto-comment option, Marketplace bonus. Video days (Dec 20–22) are not cut.
