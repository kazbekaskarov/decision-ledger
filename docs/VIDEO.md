# Decision Ledger — demo video script

Target length: 4:30 (the limit is 5:00). Record at 1920×1080 on askarovkazbek.atlassian.net, signed in
as the site admin, browser zoom 100%, Jira language English. Upload to YouTube as **Public** and paste the
link into Devpost.

Before recording:

- Open these tabs in order: Confluence page *Architecture Decision Log — Payments Platform*, Jira project
  Payment → **Decision Ledger** tab, issue **KAN-2**, Claude Code in a terminal (for 3:30).
- In the ledger, check that the candidate *Publish ledger events to Kafka* is there (you confirm it on camera).
- Close notifications and other tabs.

| Time | Screen | Say |
|---|---|---|
| 0:00–0:25 | Confluence ADR page | "Teams make decisions in meeting notes, ADR pages and issue comments, and then forget them. Months later someone opens a ticket that undoes one, and nobody notices until review. Decision Ledger keeps that memory for you, inside Jira." |
| 0:25–0:50 | Scroll the ADR page, show the decision items | "Decisions written as Confluence decision items become active right away. Decisions written as prose — in pages, issues and comments — are found by the Forge LLM and wait for a person to confirm them." |
| 0:50–1:30 | Jira → Payment → **Decision Ledger** tab, Active list, then **Candidates** | "This is the ledger: every decision for this project, who made it, when, and a link to its source. Candidates are decisions the AI found. Nothing becomes active without a person." Open *Publish ledger events to Kafka*, show the quote and source, click **Confirm decision**. |
| 1:30–2:15 | Open **KAN-2** → Decisions panel | "Here is the point. This spike proposes MongoDB as the event store. The panel shows it contradicts an active decision — PostgreSQL as the primary datastore — with the verbatim quote, why it conflicts, and the people to loop in, from the Teamwork Graph." Hover **Not a conflict** and **Accept as change**. |
| 2:15–3:00 | **Create** an issue: *Expose a GraphQL API for merchant reports* / *Merchants want custom report queries, so we add a GraphQL API next to REST.* Wait ~30 s (cut the wait), reload, open **Decisions** | "New work is checked as it is written. I create an issue that adds GraphQL… and half a minute later the panel flags it against our decision to keep the public API on REST." |
| 3:00–3:30 | Ledger → **Superseded & rejected**, open the Safari decision, show **History** | "Decisions also change. When a page reverses one, it becomes a proposed change. Confirming it supersedes the old decision and keeps the history, so the ledger never lies about what is current." |
| 3:30–4:10 | Claude Code with the `decision-ledger` MCP server. Prompt: *Add a MongoDB-backed event store for the ledger service.* | "The same decisions reach coding agents. Decision Ledger is a Forge MCP server. Before writing code, the agent checks the plan, finds the PostgreSQL decision with its link, and asks before going against it." |
| 4:10–4:30 | Admin page (Settings → Apps → Decision Ledger) | "Everything runs on Atlassian: Forge functions, Forge SQL, Forge LLM and queues, no external servers. Admins set a daily AI limit and can switch scanning off. Users only see decisions from issues and pages they can open. Decision Ledger — your team's decisions, remembered." |

If Rovo works on the site before you record, add 20 seconds after 3:00: open Rovo chat → Agents →
**Decision Keeper**, ask *Why did we drop GraphQL?*, and say "The Rovo agent answers the same question
with the decision, its status and the source."
