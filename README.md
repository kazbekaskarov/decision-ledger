# Decision Ledger

A Forge app for Jira that finds the decisions a team has already made, keeps them in
one ledger with a link and a verbatim quote, and flags new work that contradicts them. It is
installed in Jira and Confluence on the same site. Its screens are in Jira, and it reads the
Confluence spaces linked to each project; the Confluence installation is what gives it access to them.

- **Capture.** Confluence decision items become active decisions. The Forge LLM finds prose decisions
  in pages, issues and comments and stores them as candidates for a person to confirm.
- **Check.** New and edited issues, and pages edited in linked spaces (checked every five minutes), are
  compared with active decisions. Conflicts show in the
  Jira issue panel, with *People to loop in* from the Teamwork Graph. A page that reverses a decision
  becomes a proposed change that supersedes the old one when confirmed.
- **Ask.** The Rovo agent *Decision Keeper* answers "why did we…?" with sources. The same five actions
  are exposed to coding agents over MCP.

Judges: see [docs/JUDGES.md](docs/JUDGES.md) for the 15-minute walk-through.

## Architecture

```
src/core/        pure domain logic: extraction, conflict checks, lifecycle, prefilter, guards (no Forge imports)
src/storage/     Forge SQL repositories + migrations; an in-memory twin used by tests
src/atlassian/   Jira, Confluence and Teamwork Graph adapters, demo content
src/handlers/    Forge entry points: triggers, scheduled space watch, queue consumer, UI resolvers, Rovo actions
src/frontend/    UI Kit: issue panel, project page (ledger), admin page
src/rovo/        Decision Keeper prompt
```

Handlers build a `Deps` object (repositories, LLM client, graph port) and call into `src/core`, so
the logic is tested without Forge. All data stays on Atlassian: Forge SQL, Forge LLM and Forge
queues, with no external egress.

## Develop

Requires Node 22+ and the Forge CLI (`npm i -g @forge/cli`).

```bash
npm install
npx vitest run          # unit tests
npx tsc --noEmit        # type check
forge lint
forge deploy -e development
forge install -e development -s <your-site>.atlassian.net -p jira
forge install -e development -s <your-site>.atlassian.net -p confluence   # needed to read pages
```

The admin page (Jira settings → Apps → Decision Ledger) has **Load demo data** to seed a project and
a space.
