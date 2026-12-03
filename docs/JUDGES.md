# Decision Ledger — notes for judges

## MCP: Decision Ledger inside coding agents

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

### Try it

1. A site admin enables the tools. In Atlassian Administration, open the site, then **Connected
   apps → Decision Ledger → Tools → Enable tools**. The app is installed in both Jira and Confluence,
   so do this for both entries. Until both are enabled, the MCP endpoint answers that the app "is
   not allowed to expose its tools over the external MCP endpoint".
2. Add the server to Claude Code:
   ```bash
   claude mcp add --transport http decision-ledger https://mcp.atlassian.com/forge/f4b4ad74-84a2-4360-b08f-dd0973bdf627
   ```
   Then run `/mcp` in Claude Code and sign in with your Atlassian account (OAuth 2.1).
3. Open a repository with [`demo/claude-code/CLAUDE.md`](../demo/claude-code/CLAUDE.md) and ask, for
   example: *"Add a MongoDB-backed event store for the ledger service."* The agent calls
   `check-text-for-conflicts`. It finds the active decision "PostgreSQL as primary datastore" from the
   Architecture Decision Log, quotes it with its link, and asks before writing any code.
