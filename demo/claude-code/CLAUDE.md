# Team decisions come first

This repository belongs to the Payments Platform team. The team records its architecture and
product decisions in Jira and Confluence, and the Decision Ledger MCP server (`decision-ledger`)
gives you access to them.

Before you make an architectural or cross-cutting change, check the ledger. Examples: a new API
style or endpoint type, a datastore, a framework or major dependency, API versioning, browser
support, feature-flag handling, auth or rate limiting.

1. Call `check-text-for-conflicts` with a one-paragraph description of the change you are about to
   make. Also call `search-decisions` with the key technology names.
2. If a returned decision is **active** and your change contradicts it, stop. Tell the user which
   decision it is, quote it, and link the source. Ask whether the decision has changed before you
   write any code.
3. If a decision is only a **candidate** (proposed, not confirmed), mention it, then go on unless
   the user says otherwise.
4. If the user tells you a new decision, offer to record it with `propose-decision`, using the link
   where it was made.

Always cite the decision's source link and quote. Never paraphrase a decision you did not get from
the ledger.
