# Decision Ledger — Devpost submission draft

Paste each section into the matching Devpost field. Devpost accepts edits until the deadline
(23 December 2026, 01:00 GMT+5).

## Basics

| Field | Value |
|---|---|
| Project name | Decision Ledger |
| Tagline | Find the decisions your team already made, and catch new work that contradicts them. |
| Category | Software Teams |
| Bonus prizes | Rovo agents · Forge app exposing an MCP server · Teamwork Graph · Marketplace (tick only after the listing is submitted) |
| Installation link | The link in `docs/JUDGES.md`, step 1 (installs into Jira and Confluence) |
| Instructions for judges | `docs/JUDGES.md` (paste it, or link to it in the repository) |
| Video | YouTube link, public, under 5 minutes (script: `docs/VIDEO.md`) |
| Images | `docs/marketplace/highlight-1-conflict.png`, `highlight-2-ledger.png`, `highlight-3-change.png` |

## Inspiration

Every software team has the same scene: a ticket proposes something the team already rejected, months
ago, in an ADR page or a comment thread. Nobody remembers where the decision was written, the new work
goes ahead, and the contradiction surfaces in code review, or in production. The decisions exist; they
are just scattered across Confluence and Jira, and nothing checks new work against them.

## What it does

Decision Ledger keeps a team's decisions in one place and checks new work against them.

- **Captures decisions.** Confluence decision items become active decisions straight away. The Forge
  LLM finds decisions written as prose in pages, issues and comments and lists them as candidates with a
  verbatim quote and a source link. Nothing else becomes active until a person confirms it.
- **Flags contradictions.** New and edited issues, and recently edited pages in linked Confluence
  spaces, are compared with active decisions. A conflict shows in the Jira issue panel with the
  decision, its quote, why it conflicts, and the people connected to it from the Teamwork Graph.
- **Tracks change.** A page that reverses a decision becomes a proposed change. Confirming it
  supersedes the old decision and keeps the history.
- **Answers questions.** The Rovo agent *Decision Keeper* answers "why did we drop GraphQL?" with the
  decision, its status and its source. The same five actions are exposed to coding agents through a
  Forge MCP server, so Claude Code or Cursor can check a plan before writing code.

## How we built it

- **Forge, Runs on Atlassian.** Forge functions, Forge SQL, Forge LLM and Forge queues only, with no
  external servers or egress.
- **UI Kit** for the Jira issue panel, the project page (the ledger) and the admin page.
- **Pipeline.** Jira events and a five-minute scheduled watch of linked Confluence spaces feed a queue.
  A cheap prefilter skips unchanged content; the Forge LLM extracts decisions and checks content against
  active ones; results are stored in Forge SQL.
- **Rovo and MCP.** One set of five actions (`search-decisions`, `get-decision`,
  `check-text-for-conflicts`, `list-open-conflicts`, `propose-decision`) backs both the `rovo:agent` and
  the `rovo:mcp` module.
- **Teamwork Graph.** *People to loop in* comes from the `confluencePageContributors`,
  `confluencePageOwners` and `jiraWorkItemComments` queries.
- **Permissions.** Every view, Rovo answer and MCP result shows a decision only to users who can open
  the issue or page it came from.
- The domain logic is pure TypeScript with no Forge imports, covered by 174 unit tests.

## Challenges we ran into

- **Cost of watching Confluence.** The first scheduled watch read every page of every linked space each
  run, about 12,000 SQL queries a day per site. It now asks Confluence for pages saved in the last ten
  minutes, so a quiet space costs one query per run.
- **Separate installations, separate databases.** Jira and Confluence installations of a Forge app have
  separate Forge SQL databases. We made Jira the single home of the ledger and use the Confluence
  installation only to read pages.
- **Trusting the AI.** An LLM that silently adds "decisions" would make the ledger useless. Every AI
  finding is a candidate with a verbatim quote until a person confirms it, and admins get a daily AI
  call limit and an off switch.

## Accomplishments that we're proud of

- A conflict appears in the issue panel about 30 seconds after someone writes contradicting work.
- The same decisions reach people in Jira, in Rovo chat, and coding agents over MCP.
- Decisions keep their history: superseded ones stay visible with what replaced them.

## What we learned

- Forge SQL, Forge LLM and queues are enough to run an AI pipeline without leaving Atlassian.
- Quoting the source verbatim matters more than a clever summary: people trust a flag they can verify.

## What's next for Decision Ledger

- Bitbucket pull requests checked against decisions before merge.
- Decision owners notified when work contradicts their decision.
- Expiring decisions ("feature flags removed within 30 days") that raise a reminder when due.

## Built with

forge · forge-sql · forge-llm · rovo · mcp · teamwork-graph · ui-kit · typescript · react · jira · confluence
