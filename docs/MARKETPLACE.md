# Decision Ledger — Marketplace listing

Text and assets for the Atlassian Marketplace listing. Assets are in [`marketplace/`](marketplace/).

## Basics

| Field | Value |
|---|---|
| App name | Decision Ledger |
| Hosting | Cloud (Forge), Runs on Atlassian |
| Product | Jira and Confluence (the app's screens are in Jira; the Confluence installation lets it read pages) |
| Category | Project management · Documentation |
| Price | Free |
| Logo | `marketplace/logo-144.png` (144×144) |
| Banner | `marketplace/banner-1120x548.png` (1120×548) |
| Privacy policy | <https://gist.github.com/kazbekaskarov/e091b860945c6c68316281e75c4e549a> |
| Support | The contact on the developer console distribution page |

## Tagline

Find the decisions your team already made, and catch new work that contradicts them.

## Summary

Decision Ledger collects the decisions your team made in Confluence pages and Jira issues into one
ledger, each with its source link and a verbatim quote. When a new issue or page goes against an
active decision, the issue panel shows the conflict and who to talk to.

## Description

Teams make decisions in meeting notes, ADR pages and issue comments, and then forget them. Months
later someone opens a ticket that undoes one, and nobody notices until review.

Decision Ledger keeps that memory for you:

- **Captures decisions.** Confluence decision items become active decisions straight away. The Forge
  LLM finds decisions written as prose in pages, issues and comments and lists them as candidates.
  Nothing else becomes active until a person confirms it.
- **Flags contradictions.** New and edited issues, and pages edited in linked Confluence spaces, are
  compared with active decisions. A conflict shows in the issue panel with the decision, its quote,
  and the people connected to it from the Teamwork Graph.
- **Tracks changes.** A page that reverses a decision becomes a proposed change. Confirm it and the old
  decision is marked superseded, with the history kept.
- **Answers questions.** Ask the Rovo agent *Decision Keeper* "why did we drop GraphQL?" and get the
  decision, its status and its source. The same tools are available to coding agents over MCP.

Everything runs on Atlassian: Forge SQL, Forge LLM and Forge queues, with no external servers. Users
see a decision only if they can open the issue or page it came from.

## Highlights

Each image is 1840×900 with a 580×330 crop. Captions are at most 220 characters.

| # | Image | Title | Caption |
|---|---|---|---|
| 1 | `marketplace/highlight-1-conflict.png` | Catch contradictions in the issue | When new work goes against an active decision, the issue panel shows the decision, a verbatim quote from its source, why it conflicts, and the people to loop in. |
| 2 | `marketplace/highlight-2-ledger.png` | One ledger for every decision | Every decision from Confluence and Jira in a project tab, with who decided, when, and a link to the source. Candidates wait for a person to confirm them. |
| 3 | `marketplace/highlight-3-rovo.png` | Ask why, get the source | The Rovo agent Decision Keeper answers "why did we…?" with the decision, its status, a quote and the link. Coding agents get the same tools over MCP. |

## Data and security answers

| Question | Answer |
|---|---|
| Does the app store data outside Atlassian? | No. Forge SQL only. |
| Does the app send data to third parties? | No. The Forge LLM runs inside Atlassian. |
| What end-user data is stored? | Atlassian account IDs of the people who made, confirmed or resolved a decision or conflict. No names or emails. |
| Retention | While the app is installed; removed per Forge data retention on uninstall. |
| Data residency | Follows the Forge platform. |
