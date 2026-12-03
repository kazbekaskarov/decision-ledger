# Decision Ledger — Privacy Policy

Last updated: 3 December 2026

Decision Ledger is a Forge app for Jira and Confluence. It runs entirely on Atlassian's Forge
platform ("Runs on Atlassian"). It sends no data to servers outside Atlassian.

## What the app reads

The app reads Jira issues and comments and Confluence pages on the site where it is installed. It
reads only content that the app, or the user who is using the app, is allowed to see.

## What the app stores

The app stores the following in Forge SQL, inside Atlassian's platform and tied to your site's
installation:

- **Decisions** found in your content: title, statement, rationale, a short verbatim quote, a link
  to the source issue or page, and tags.
- **Atlassian account IDs** of the people who made, confirmed or resolved a decision or a conflict.
  The app does not store names, email addresses or other profile data. Names are looked up from
  Atlassian when a page is displayed.
- **Conflicts** between new work and existing decisions: a link to the issue or page, a short quote
  and an explanation.
- Content hashes used to skip unchanged content, the app's settings, and a daily count of AI calls.

## AI processing

The app analyses content with the Forge LLM, which Atlassian hosts inside its platform. The content
is not used to train models, and it is not sent to the app developer or to any other third party.

## Who can see the data

Inside Jira, Confluence, Rovo and the app's MCP tools, a user sees a decision only if they can open
the issue or page it came from. The developer of the app has no access to your site's data.

## Retention and deletion

Data stays in the installation's Forge storage while the app is installed. When the app is
uninstalled, Atlassian deletes the app's stored data according to the Forge platform's data
retention rules. A site admin can also reject decisions and dismiss conflicts in the app at any
time.

## Contact

Questions about this policy: see the contact listed on the app's installation page.
