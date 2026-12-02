# Decision Ledger Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Forge app that extracts decisions from Jira and Confluence into a human-confirmed ledger, warns when new work contradicts an active decision, and answers questions through a Rovo agent and an MCP server, with Teamwork Graph integration.

**Architecture:** A pure TypeScript core (`src/core`, no Forge imports) holds parsing, prompts, output validation, dedupe, pre-filtering and pipeline orchestration, and is unit-tested with Vitest against in-memory repositories and a fake LLM. Thin adapters (`src/storage/sql.ts`, `src/atlassian/*`, `src/llm/forge.ts`) bind the core to Forge SQL, Jira/Confluence REST, Teamwork Graph and Forge LLM. Triggers, resolvers and Rovo actions are entry points that build a `Deps` object and call the core. UI is Forge UI Kit.

**Tech Stack:** Forge (UI Kit, `trigger`, `consumer` + `@forge/events` queue, `rovo:agent`, `action`, `rovo:mcp`, `graph:connector`), `@forge/api`, `@forge/sql`, `@forge/llm`, `@forge/teamwork-graph`, `@forge/resolver`, `@forge/react`, TypeScript, Vitest, Zod.

**Spec:** `docs/superpowers/specs/2026-12-03-decision-ledger-design.md`

## Global Constraints

- Hard deadline: Devpost submission complete before **2026-12-23 01:00 GMT+5**. Target "submitted" by 2026-12-22 18:00 GMT+5.
- Category: **Apps for Software Teams**. Bonuses claimed: Rovo agents, Atlassian MCP, Teamwork Graph, Marketplace.
- Video: public YouTube, **under 5 minutes**. Days 2026-12-20..22 are reserved for video + submission and are never used for features.
- LLM-found decisions are stored as `candidate`; contradiction checks use only `active` decisions. Native Confluence Decision items are stored `active`.
- Every decision and every warning shown anywhere carries `sourceUrl` and a verbatim `sourceExcerpt` / `targetExcerpt`.
- An LLM-returned excerpt that is not a substring of the source text (after whitespace normalisation) is discarded.
- Cost controls: daily LLM call quota per install default **200**; bulk scan max **50** documents per run; skip unchanged content by SHA-256 hash; admin kill switch `autoScanEnabled` disables all automatic LLM calls (Rovo/MCP read paths keep working).
- Auto-comment on Jira issues: setting `autoComment`, default **false**.
- Visibility: a decision is returned to a user only if that user can view its source (checked `asUser`, cached 5 minutes).
- Thresholds: extraction `MIN_EXTRACTION_CONFIDENCE = 0.7`; conflict `MIN_CONFLICT_CONFIDENCE = 0.8`; pre-filter `PREFILTER_TOP_N = 8`; dedupe Jaccard `DUPLICATE_THRESHOLD = 0.8`; source text truncated to `MAX_SOURCE_CHARS = 12000` before prompting.
- `rovo:mcp` apps must also define `app.rovo` metadata (required from 2027-01-05; add now).
- UI copy and prompts in English.
- Pre-agreed cuts if behind schedule, in this order: Task 11 (Confluence surfaces), TWG write in Task 14 (keep read), auto-comment in Task 6, Task 16 (Marketplace).

## Review Focus

1. **Self-triggered loops** — the app posting a Jira comment fires `avi:jira:updated:issue`; events caused by the app's own account must be ignored, not re-processed. Test in Task 6.
2. **Hallucinated or malformed LLM output** — non-JSON, wrong shape, or excerpts not present in the source must yield zero candidates/conflicts, never a crash or an invented quote. Tests in Tasks 3 and 6.
3. **Very long or empty documents** — a 200 KB page or an empty issue must not exceed prompt limits or throw; text is truncated to `MAX_SOURCE_CHARS` and empty text skips the LLM. Test in Task 5.
4. **Deleted sources / revoked access** — a decision whose source returns 403/404 to the viewer is hidden from that viewer (ledger, Rovo, MCP), not shown with a broken link. Test in Task 7.
5. **Quota exhaustion mid-scan** — when the daily quota or kill switch stops LLM calls during a 50-doc scan, remaining docs are reported as "deferred", hashes for unprocessed docs are not written, and rerunning later picks them up. Test in Task 5.

---

## File Structure

```
manifest.yml                     Forge modules, scopes, app.rovo metadata
package.json / tsconfig.json / vitest.config.ts
src/config.ts                    constants above + MODELS {small, large}
src/core/types.ts                domain types (Decision, Conflict, SourceDoc, Settings)
src/core/hash.ts                 contentHash
src/core/adf.ts                  ADF → text, native Decision item extraction
src/core/text.ts                 normalise, truncate, excerptInSource, tokenize
src/core/extract.ts              extraction prompt + parser
src/core/dedupe.ts               findDuplicate
src/core/prefilter.ts            selectRelevant
src/core/conflict.ts             conflict prompt + parser
src/core/ports.ts                repository + LLM + graph port interfaces, Deps
src/core/guard.ts                canCallLlm (kill switch + quota)
src/core/pipeline/extraction.ts  processSource, scanSources
src/core/pipeline/contradiction.ts checkSource
src/core/lifecycle.ts            confirm, reject, edit, supersede, dismissConflict, acceptConflictAsChange
src/storage/memory.ts            in-memory repos (tests)
src/storage/migrations.ts        Forge SQL DDL
src/storage/sql.ts               Forge SQL repos
src/llm/forge.ts                 LlmClient over @forge/llm
src/atlassian/jira.ts            fetch issue/comments as SourceDoc, post comment
src/atlassian/confluence.ts      fetch page as SourceDoc
src/atlassian/permissions.ts     filterVisible
src/atlassian/twg.ts             publishDecision, peopleToLoopIn
src/atlassian/demo.ts            seed demo project/space content
src/index.ts                     exports all handlers referenced by manifest
src/handlers/triggers.ts         Jira/Confluence event handlers
src/handlers/queue.ts            scan queue consumer
src/handlers/resolvers.ts        UI resolver functions
src/handlers/rovo.ts             Rovo/MCP action functions
src/frontend/issuePanel.tsx      Jira issue panel
src/frontend/ledgerPage.tsx      Jira project page (ledger)
src/frontend/adminPage.tsx       admin page
src/frontend/confluenceByline.tsx Confluence byline item
src/frontend/components/*.tsx    DecisionCard, ConflictCard, CandidateCard
tests/**                         Vitest tests mirroring src/
demo/                            demo content (ADF fixtures used by seeding)
docs/JUDGES.md                   install + test instructions for judges
```

---

### Task 1: Environment and app skeleton (Dec 3–4)

**Files:**
- Create: `manifest.yml`, `package.json`, `tsconfig.json`, `vitest.config.ts`, `src/index.ts`, `src/config.ts`, `.gitignore`, `tests/smoke.test.ts`

**Interfaces:**
- Produces: `src/config.ts` exports `MIN_EXTRACTION_CONFIDENCE`, `MIN_CONFLICT_CONFIDENCE`, `PREFILTER_TOP_N`, `DUPLICATE_THRESHOLD`, `MAX_SOURCE_CHARS`, `DEFAULT_DAILY_LLM_QUOTA = 200`, `MAX_SCAN_DOCS = 50`, `PERMISSION_CACHE_MS = 300_000`, `MODELS: { small: string; large: string }`.

- [ ] **Step 1:** User creates a free Atlassian developer site with Jira, Confluence and Rovo (https://go.atlassian.com/cloud-dev), and an API token. Verify: Jira and Confluence open; Rovo chat is available.
- [ ] **Step 2:** `npm install -g @forge/cli` then `forge login`. Verify: `forge whoami` prints the account.
- [ ] **Step 3:** In `d:\attlasian hackathon`: `git init`; `forge create` (template: UI Kit, Jira issue panel, TypeScript if offered) into the repo root; rename app to `Decision Ledger`. Add `vitest`, `zod`, `typescript`.
- [ ] **Step 4:** Read the current `@forge/llm` docs and the Forge LLM enablement steps; enable Forge LLM for the app; put the exact small (Haiku-class) and large (Sonnet-class) model ids into `MODELS`. Record the price per 1M tokens in the spec §6a.
- [ ] **Step 5:** Write `tests/smoke.test.ts` asserting `DEFAULT_DAILY_LLM_QUOTA === 200` and `MAX_SCAN_DOCS === 50`. Run `npx vitest run` → PASS.
- [ ] **Step 6:** `forge deploy` and `forge install --site <site> --product jira`, then `--product confluence`. Verify: the hello-world issue panel renders on an issue.
- [ ] **Step 7:** Commit `chore: forge app skeleton`.

### Task 2: Domain types, text utilities, ADF parsing

**Files:**
- Create: `src/core/types.ts`, `src/core/hash.ts`, `src/core/text.ts`, `src/core/adf.ts`
- Test: `tests/core/text.test.ts`, `tests/core/adf.test.ts`, `tests/fixtures/adf/*.json`

**Interfaces:**
- Produces:
  - `type DecisionStatus = 'candidate' | 'active' | 'superseded' | 'rejected'`
  - `type SourceType = 'confluence_decision_item' | 'confluence_page' | 'jira_issue' | 'jira_comment' | 'manual'`
  - `interface Decision { id: string; title: string; statement: string; rationale: string | null; status: DecisionStatus; sourceType: SourceType; sourceId: string; sourceUrl: string; sourceExcerpt: string; scopeProjectKey: string | null; scopeSpaceKey: string | null; tags: string[]; decidedBy: string | null; decidedAt: string | null; confirmedBy: string | null; confirmedAt: string | null; supersededBy: string | null; supersedes: string | null; confidence: number | null; createdAt: string }`
  - `type NewDecision = Omit<Decision, 'id' | 'createdAt'>`
  - `type ConflictStatus = 'open' | 'dismissed' | 'accepted_as_change'`
  - `interface Conflict { id: string; decisionId: string; targetType: 'jira_issue' | 'confluence_page'; targetId: string; targetUrl: string; explanation: string; targetExcerpt: string; status: ConflictStatus; createdAt: string; resolvedBy: string | null }`
  - `interface SourceDoc { type: SourceType; id: string; url: string; title: string; text: string; adf?: unknown; projectKey?: string; spaceKey?: string; authorAccountId?: string; updatedAt: string; parentIssueKey?: string }`
  - `interface Settings { autoScanEnabled: boolean; autoComment: boolean; dailyLlmQuota: number; spaceProjectMap: Record<string, string> }`
  - `contentHash(text: string): string` (sha256 hex, `node:crypto`)
  - `normalize(text: string): string` (collapse whitespace)
  - `truncate(text: string, max = MAX_SOURCE_CHARS): string`
  - `excerptInSource(excerpt: string, source: string): boolean` (whitespace-normalised, case-insensitive substring)
  - `tokenize(text: string): Set<string>` (lowercase words ≥3 chars, English stopwords removed)
  - `adfToText(adf: unknown): string`
  - `extractNativeDecisions(adf: unknown): Array<{ statement: string; excerpt: string }>` — only `decisionItem` nodes with `attrs.state === 'DECIDED'`

- [ ] **Step 1:** Write tests: `excerptInSource('We will  NOT use GraphQL', 'Team agreed: we will not use graphql for v2')` → true; false for a paraphrase; `truncate` keeps length ≤ max; `tokenize('The GraphQL API and the API')` → `{'graphql','api'}`.
- [ ] **Step 2:** Write ADF tests with fixtures: page with two `decisionList` items (one `DECIDED`, one `UNDECIDED`) → one native decision with its statement text; nested paragraphs/tables/mentions flattened by `adfToText`; malformed ADF (`null`, `{}`) → `''` and `[]`.
- [ ] **Step 3:** Run `npx vitest run tests/core` → FAIL.
- [ ] **Step 4:** Implement the files above.
- [ ] **Step 5:** Run → PASS. Commit `feat(core): types, text utils, ADF parsing`.

### Task 3: Extraction prompt, parser, dedupe

**Files:**
- Create: `src/core/extract.ts`, `src/core/dedupe.ts`
- Test: `tests/core/extract.test.ts`, `tests/core/dedupe.test.ts`

**Interfaces:**
- Consumes: `SourceDoc`, `truncate`, `excerptInSource`, `tokenize`, `Decision`.
- Produces:
  - `interface ExtractedDecision { title: string; statement: string; rationale: string | null; excerpt: string; tags: string[]; confidence: number }`
  - `buildExtractionPrompt(doc: SourceDoc): { system: string; user: string }` — instructs: only settled, explicit decisions; ignore proposals, questions, "let's try"; return JSON `{"decisions":[...]}`; excerpt copied verbatim; ≤5 tags; title ≤ 80 chars.
  - `parseExtraction(raw: string, sourceText: string): ExtractedDecision[]` — Zod-validated; tolerates ```json fences; drops items with `confidence < MIN_EXTRACTION_CONFIDENCE` or excerpt not in source; any parse failure → `[]`.
  - `findDuplicate(statement: string, existing: Decision[]): Decision | null` — Jaccard over `tokenize` ≥ `DUPLICATE_THRESHOLD`, ignoring `rejected`.

- [ ] **Step 1:** Tests for `parseExtraction`: valid JSON → items; fenced JSON → items; `"sorry, I can't"` → `[]`; item with excerpt absent from source → dropped; confidence 0.5 → dropped; item missing `statement` → dropped (others kept).
- [ ] **Step 2:** Test `buildExtractionPrompt` output contains the doc title, the truncated text, and the words "verbatim" and "JSON".
- [ ] **Step 3:** Tests for `findDuplicate`: near-identical statement → match; unrelated → null; matching `rejected` decision ignored.
- [ ] **Step 4:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 5:** Commit `feat(core): extraction prompt, parser, dedupe`.

### Task 4: Ports, in-memory repos, Forge SQL storage, LLM adapter

**Files:**
- Create: `src/core/ports.ts`, `src/storage/memory.ts`, `src/storage/migrations.ts`, `src/storage/sql.ts`, `src/llm/forge.ts`
- Modify: `manifest.yml` (Forge SQL as the docs require)
- Test: `tests/storage/memory.test.ts`

**Interfaces:**
- Produces (in `src/core/ports.ts`):
  - `interface DecisionFilter { status?: DecisionStatus[]; q?: string; projectKey?: string; spaceKey?: string; sourceId?: string; limit?: number; offset?: number }`
  - `interface DecisionRepo { insert(d: NewDecision): Promise<Decision>; get(id: string): Promise<Decision | null>; update(id: string, patch: Partial<NewDecision>): Promise<Decision>; list(f: DecisionFilter): Promise<Decision[]>; count(f: DecisionFilter): Promise<number> }`
  - `interface ConflictRepo { insert(c: Omit<Conflict, 'id' | 'createdAt'>): Promise<Conflict>; get(id: string): Promise<Conflict | null>; update(id: string, patch: Partial<Conflict>): Promise<Conflict>; listForTarget(targetType: Conflict['targetType'], targetId: string, status?: ConflictStatus): Promise<Conflict[]>; listForDecision(decisionId: string, status?: ConflictStatus): Promise<Conflict[]>; listOpen(limit?: number): Promise<Conflict[]> }`
  - `interface SourceRepo { getHash(type: SourceType, id: string): Promise<string | null>; setHash(type: SourceType, id: string, hash: string): Promise<void> }`
  - `interface SettingsRepo { get(): Promise<Settings>; set(patch: Partial<Settings>): Promise<Settings> }`
  - `interface UsageRepo { llmCallsOn(day: string): Promise<number>; incrementLlmCalls(day: string): Promise<number> }`
  - `interface LlmClient { complete(req: { system: string; user: string; model: 'small' | 'large'; maxTokens: number }): Promise<string> }`
  - `interface GraphPort { publishDecision(d: Decision): Promise<void>; peopleToLoopIn(conflict: Conflict, decision: Decision): Promise<Array<{ accountId: string; displayName: string }>> }` (implemented in Task 14)
  - `interface Deps { decisions: DecisionRepo; conflicts: ConflictRepo; sources: SourceRepo; settings: SettingsRepo; usage: UsageRepo; llm: LlmClient; graph?: GraphPort; now: () => Date; appAccountId: string }`
  - `createMemoryDeps(overrides?: Partial<Deps>): Deps` in `src/storage/memory.ts` (default settings `autoScanEnabled: true, autoComment: false, dailyLlmQuota: 200, spaceProjectMap: {}`)
  - `createSqlDeps(appAccountId: string): Deps` in `src/storage/sql.ts`; `runMigrations(): Promise<void>` in `src/storage/migrations.ts`
  - `createForgeLlm(): LlmClient` in `src/llm/forge.ts`

- [ ] **Step 1:** Contract tests against `createMemoryDeps()`: insert→get roundtrip; `list({status:['active'], q:'graphql'})` filters on title/statement; `count` matches `list` without paging; `listForTarget` filters by status; settings defaults; `incrementLlmCalls` returns running count per day.
- [ ] **Step 2:** Run → FAIL. Implement memory repos. Run → PASS.
- [ ] **Step 3:** Implement SQL DDL (tables `decisions`, `conflicts`, `processed_sources`, `settings`, `llm_usage`; `tags` stored as JSON text; indexes on `status`, `source_id`, `scope_project_key`) and SQL repos with parameterised statements only. Implement `createForgeLlm` per the `@forge/llm` docs read in Task 1.
- [ ] **Step 4:** Add a temporary resolver `debugStorage` that runs migrations, inserts and reads one decision; deploy; verify the roundtrip in `forge logs`; remove the debug entry.
- [ ] **Step 5:** Commit `feat(storage): ports, memory and Forge SQL repositories`.

### Task 5: Extraction pipeline, guard, triggers and bulk scan (Dec 5–7)

**Files:**
- Create: `src/core/guard.ts`, `src/core/pipeline/extraction.ts`, `src/atlassian/jira.ts`, `src/atlassian/confluence.ts`, `src/handlers/triggers.ts`, `src/handlers/queue.ts`
- Modify: `manifest.yml` (triggers `avi:jira:created:issue`, `avi:jira:updated:issue`, `avi:confluence:created:page`, `avi:confluence:updated:page`; `consumer` for queue `scan-queue`; scopes `read:jira-work`, Confluence read scopes the fetchers need), `src/index.ts`
- Test: `tests/core/guard.test.ts`, `tests/core/pipeline/extraction.test.ts`

**Interfaces:**
- Consumes: Tasks 2–4.
- Produces:
  - `canCallLlm(deps: Deps): Promise<boolean>` — false if `!autoScanEnabled` or today's count ≥ `dailyLlmQuota`; `recordLlmCall(deps: Deps): Promise<void>`.
  - `type ProcessResult = { status: 'processed' | 'unchanged' | 'deferred' | 'empty'; created: number }`
  - `processSource(doc: SourceDoc, deps: Deps): Promise<ProcessResult>` — order: empty text → `empty`; hash unchanged → `unchanged`; native decisions inserted `active` (skip if `findDuplicate`); if `!canCallLlm` → `deferred` (hash NOT written); else LLM `small` extraction → `candidate`s (skip duplicates); write hash last.
  - `scanSources(docs: SourceDoc[], deps: Deps): Promise<{ processed: number; unchanged: number; deferred: number; created: number }>` — processes at most `MAX_SCAN_DOCS`.
  - `fetchIssueDocs(issueKey: string): Promise<SourceDoc[]>` (issue doc + one doc per comment with `parentIssueKey`), `fetchPageDoc(pageId: string): Promise<SourceDoc>`, `listProjectIssueKeys(projectKey: string, limit: number): Promise<string[]>`, `listSpacePageIds(spaceKey: string, limit: number): Promise<string[]>`.
  - Queue payload `{ kind: 'scan'; projectKey?: string; spaceKey?: string; requestedBy: string }`.

- [ ] **Step 1:** Guard tests: kill switch off → false; quota 200 reached → false; otherwise true.
- [ ] **Step 2:** Pipeline tests with `createMemoryDeps` + fake LLM (records calls, returns fixture JSON):
  - native Decision item → one `active` decision, LLM still called for the remaining text;
  - LLM candidates stored as `candidate` with `sourceUrl` and excerpt;
  - same doc twice → second returns `unchanged`, LLM called once;
  - empty text → `empty`, no LLM call;
  - 200 KB text → the prompt `user` contains at most `MAX_SOURCE_CHARS` of source text (Review Focus 3);
  - quota reaches its limit after the 3rd doc of a 5-doc scan → `deferred: 2`, no hash written for those 2; rerun after the day changes processes them (Review Focus 5);
  - duplicate of an existing active decision → not inserted.
- [ ] **Step 3:** Run → FAIL. Implement `guard.ts` and `extraction.ts`. Run → PASS.
- [ ] **Step 4:** Implement fetchers (`asApp` REST; Jira description/comments ADF → `adfToText`; Confluence body in `atlas_doc_format`), trigger handlers that build `createSqlDeps` + `createForgeLlm` and call `processSource`, and the queue consumer that runs `scanSources`. Events whose actor is `appAccountId` are ignored.
- [ ] **Step 5:** Deploy; create a Jira issue whose description says "Decision: we will use Postgres, not MongoDB, because of reporting joins"; verify in `forge logs` that one candidate is created; saving the same content again produces `unchanged`.
- [ ] **Step 6:** Commit `feat: decision extraction pipeline with triggers and bulk scan`.

### Task 6: Contradiction pipeline (Dec 8–9)

**Files:**
- Create: `src/core/prefilter.ts`, `src/core/conflict.ts`, `src/core/pipeline/contradiction.ts`
- Modify: `src/handlers/triggers.ts` (call `checkSource` after `processSource`), `src/atlassian/jira.ts` (`postComment(issueKey: string, adfBody: unknown): Promise<void>`)
- Test: `tests/core/prefilter.test.ts`, `tests/core/conflict.test.ts`, `tests/core/pipeline/contradiction.test.ts`

**Interfaces:**
- Consumes: Tasks 2–5.
- Produces:
  - `selectRelevant(text: string, decisions: Decision[], topN = PREFILTER_TOP_N, boost?: { projectKey?: string; spaceKeys?: string[] }): Decision[]` — score = token overlap with title+statement+tags, +1 if scope matches boost (`spaceKeys` from `spaceProjectMap`); only `active`; zero-score excluded.
  - `interface Verdict { decisionId: string; kind: 'conflict' | 'reversal' | 'none'; confidence: number; explanation: string; targetExcerpt: string }`
  - `buildConflictPrompt(doc: SourceDoc, decisions: Decision[]): { system: string; user: string }`
  - `parseConflictVerdicts(raw: string, sourceText: string, allowedIds: string[]): Verdict[]` — drops unknown ids, confidence < `MIN_CONFLICT_CONFIDENCE`, excerpts not in source.
  - `checkSource(doc: SourceDoc, deps: Deps, postComment?: (issueKey: string, adf: unknown) => Promise<void>): Promise<{ conflicts: number; supersedeCandidates: number; skipped?: 'no-candidates' | 'quota' | 'self' }>` — `conflict` → open `Conflict` (no duplicate open conflict for same decision+target); `reversal` → new `candidate` with `supersedes = decisionId`; model `large`; if `autoComment` and new conflicts on a Jira doc → one comment per (decision, issue).

- [ ] **Step 1:** Prefilter tests: GraphQL issue ranks the GraphQL decision first; superseded decisions never returned; empty pool → `[]`.
- [ ] **Step 2:** Parser tests: valid verdicts; unknown decision id dropped; confidence 0.6 dropped; hallucinated excerpt dropped; garbage → `[]` (Review Focus 2).
- [ ] **Step 3:** Pipeline tests: conflict creates one open `Conflict`; rerun on the same content does not duplicate; reversal creates a `candidate` with `supersedes`; no relevant decisions → LLM not called; `doc.authorAccountId === deps.appAccountId` → `skipped: 'self'`, no LLM call (Review Focus 1); `autoComment: true` → `postComment` called once, `false` → never.
- [ ] **Step 4:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 5:** Deploy; make a "We will not adopt GraphQL" decision `active` (via Task 8 UI if ready, otherwise a temporary debug resolver), create issue "Add GraphQL endpoint for reports"; verify a conflict row in logs.
- [ ] **Step 6:** Commit `feat: contradiction detection`.

### Task 7: Visibility filter

**Files:**
- Create: `src/atlassian/permissions.ts`
- Test: `tests/atlassian/permissions.test.ts`

**Interfaces:**
- Produces: `interface SourceAccessChecker { canView(accountId: string, type: SourceType, sourceId: string): Promise<boolean> }`; `createAsUserChecker(): SourceAccessChecker` (Jira issue / Confluence page GET via `asUser`; 403/404 → false; `manual` → true); `filterVisible(accountId: string, decisions: Decision[], checker: SourceAccessChecker, now?: () => number): Promise<Decision[]>` with a per-(account, source) cache of `PERMISSION_CACHE_MS`.

- [ ] **Step 1:** Tests with a fake checker: hidden source removed; cache hit within 5 minutes does not call the checker again; after expiry it calls again; checker throwing → treated as not visible (Review Focus 4).
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3:** Commit `feat: per-user visibility filter`.

### Task 8: Lifecycle actions and Jira issue panel (Dec 10–11)

**Files:**
- Create: `src/core/lifecycle.ts`, `src/handlers/resolvers.ts`, `src/frontend/issuePanel.tsx`, `src/frontend/components/DecisionCard.tsx`, `src/frontend/components/ConflictCard.tsx`, `src/frontend/components/CandidateCard.tsx`
- Modify: `manifest.yml` (`jira:issuePanel` titled "Decisions"), `src/index.ts`
- Test: `tests/core/lifecycle.test.ts`, `tests/handlers/resolvers.test.ts`

**Interfaces:**
- Produces (`src/core/lifecycle.ts`, `deps: Deps` last):
  - `confirmDecision(id: string, accountId: string, deps): Promise<Decision>` → `active`, `confirmedBy/At` set; if `supersedes` set, old decision → `superseded` with `supersededBy`, and its open conflicts → `dismissed`; calls `deps.graph?.publishDecision` (errors logged, swallowed).
  - `rejectDecision(id, accountId, deps)` → `rejected`; only from `candidate`, otherwise throws `InvalidTransition`.
  - `editDecision(id, patch: Pick<Partial<NewDecision>, 'title' | 'statement' | 'rationale' | 'tags'>, accountId, deps)`.
  - `supersedeDecision(oldId: string, statement: string, accountId: string, deps): Promise<Decision>` → creates a decision with `supersedes = oldId` and confirms it.
  - `dismissConflict(id, accountId, deps)` → `dismissed`.
  - `acceptConflictAsChange(id, accountId, deps): Promise<Decision>` → conflict `accepted_as_change`; returns new `candidate` built from the conflict's target excerpt with `supersedes = conflict.decisionId`.
  - `class InvalidTransition extends Error`.
- Resolver keys: `getIssuePanel({ issueKey }) → { conflicts: Array<Conflict & { decision: Decision; people: Array<{ accountId: string; displayName: string }> }>; candidates: Decision[] }` (`people` is `[]` until Task 14), `confirmDecision`, `rejectDecision`, `editDecision`, `dismissConflict`, `acceptConflictAsChange`. Every read passes through `filterVisible` with the caller's `accountId`.

- [ ] **Step 1:** Lifecycle tests for each function, including: confirming a superseding candidate marks the old one `superseded` and dismisses its open conflicts; rejecting an `active` decision throws `InvalidTransition`; graph publisher throwing does not fail confirm.
- [ ] **Step 2:** Resolver test: `getIssuePanel` hides a conflict whose decision source the caller cannot view.
- [ ] **Step 3:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 4:** Build the issue panel per spec §5.3: conflicts first (decision title, quoted decision excerpt, quoted issue excerpt, explanation, decided-by/date, [Open source] [Not a conflict] [Accept as change]); then candidates found in this issue ([Confirm] [Edit] [Reject]); empty state "No decisions or conflicts for this issue."; visible loading and error states.
- [ ] **Step 5:** Deploy; on the GraphQL issue verify the warning renders, "Not a conflict" removes it, and a candidate can be confirmed. Commit `feat: decision lifecycle and Jira issue panel`.

### Task 9: Ledger page (Dec 12)

**Files:**
- Create: `src/frontend/ledgerPage.tsx`
- Modify: `manifest.yml` (`jira:projectPage` "Decision Ledger"), `src/handlers/resolvers.ts`
- Test: `tests/handlers/resolvers.test.ts`

**Interfaces:**
- Produces resolver keys: `listDecisions({ status?, q?, projectKey?, limit, offset }) → { items: Decision[]; total: number }`, `getDecision({ id }) → { decision: Decision; history: Decision[]; openConflicts: Conflict[] }` (history = supersede chain, oldest → newest), `supersedeDecision({ id, statement })`.

- [ ] **Step 1:** Tests: `listDecisions` paging with filters (`total` correct); `getDecision` history order oldest → newest.
- [ ] **Step 2:** Run → FAIL. Implement resolvers. Run → PASS.
- [ ] **Step 3:** Build the page: tabs Active / Candidates (count badge) / Superseded & rejected; search box; table (title, decided by, date, source link, tags); row opens detail (statement, rationale, source quote, history chain, open conflicts, [Supersede…]).
- [ ] **Step 4:** Deploy; verify on the dev project. Commit `feat: ledger project page`.

### Task 10: Admin page, scan, settings, demo data (Dec 13)

**Files:**
- Create: `src/frontend/adminPage.tsx`, `src/atlassian/demo.ts`, `demo/*.json` (ADF for 3 Confluence pages incl. an ADR log with native Decision items and meeting notes; 6 Jira issues with comments; one later page reversing a decision)
- Modify: `manifest.yml` (`jira:adminPage`; write scopes to create pages/issues), `src/handlers/resolvers.ts`
- Test: `tests/handlers/resolvers.test.ts`

**Interfaces:**
- Produces resolver keys: `getAdmin() → { settings: Settings; llmCallsToday: number }`, `updateSettings(patch: Partial<Settings>) → Settings`, `startScan({ projectKey?, spaceKey? })` (enqueues `scan-queue`), `loadDemoData({ projectKey, spaceKey }) → { pagesCreated: number; issuesCreated: number }` (then enqueues a scan).
- `seedDemo(projectKey: string, spaceKey: string): Promise<{ pageIds: string[]; issueKeys: string[] }>` in `src/atlassian/demo.ts` — uses existing project/space chosen by the admin.

- [ ] **Step 1:** Test `updateSettings` rejects `dailyLlmQuota` < 0 or > 5000 and non-boolean toggles.
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3:** Write demo content: decisions on GraphQL (not adopting, with rationale), Postgres vs MongoDB, Safari support, feature-flag policy, API versioning; one later page reverses the Safari decision. The "Add GraphQL endpoint for reports" issue is NOT seeded — judges create it (instructions only).
- [ ] **Step 4:** Build admin page: kill switch, auto-comment toggle, quota, LLM calls today, space→project map editor, Scan button with result summary (processed/unchanged/deferred/created), Load demo data with project/space pickers.
- [ ] **Step 5:** On a fresh project+space run Load demo data; verify the ledger shows native decisions active and ≥3 candidates; confirm them. Commit `feat: admin page, scanning and demo data`.

### Task 11: Confluence byline (Dec 14) — first cut if behind

**Files:**
- Create: `src/frontend/confluenceByline.tsx`
- Modify: `manifest.yml` (`confluence:contentBylineItem`), `src/handlers/resolvers.ts`
- Test: `tests/handlers/resolvers.test.ts`

**Interfaces:**
- Produces resolver key `getPagePanel({ pageId })` with the same shape as `getIssuePanel`; byline shows "N decisions · M conflicts" and opens the same cards.

- [ ] **Step 1:** Test: `getPagePanel` returns only conflicts with `targetType: 'confluence_page'` for that page.
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3:** Deploy; verify on the demo ADR page. Commit `feat: Confluence byline`.

### Task 12: Rovo agent "Decision Keeper" (Dec 15)

**Files:**
- Create: `src/handlers/rovo.ts`, `src/rovo/prompt.md`
- Modify: `manifest.yml` (`rovo:agent` key `decision-keeper`, name `Decision Keeper`, `conversationStarters`; `action` modules below), `src/index.ts`
- Test: `tests/handlers/rovo.test.ts`

**Interfaces:**
- Produces action keys (all `function` actions; outputs compact JSON, every item with `sourceUrl` + excerpt):
  - `search-decisions` (`GET`): `query: string`, `status?: string` → top 10 visible decisions.
  - `get-decision` (`GET`): `id: string`.
  - `check-text-for-conflicts` (`GET`): `text: string` → `selectRelevant` + conflict prompt on an ad-hoc `SourceDoc` (`type: 'manual'`); does **not** persist; respects `canCallLlm`.
  - `list-open-conflicts` (`GET`): `projectKey?: string`.
  - `propose-decision` (`CREATE`): `statement: string`, `rationale?: string`, `sourceUrl: string` → stores a `candidate` (`sourceType: 'manual'`).
- Handlers: `searchDecisionsAction`, `getDecisionAction`, `checkTextForConflictsAction`, `listOpenConflictsAction`, `proposeDecisionAction`, each `(payload: Record<string, unknown> & { context?: unknown }) => Promise<string>`; caller accountId from the invocation context.

- [ ] **Step 1:** Tests: each action returns only visible decisions; `check-text-for-conflicts` returns `{ "quotaExceeded": true }` when the guard fails; `propose-decision` creates a `candidate`, never `active`.
- [ ] **Step 2:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 3:** Agent prompt: always cite source link + quote; never state a decision not returned by an action; suggest `propose-decision` when the user states a new decision.
- [ ] **Step 4:** Deploy; in Rovo chat ask "Why did we drop GraphQL?" → answer cites the ADR link. Commit `feat: Rovo agent Decision Keeper`.

### Task 13: MCP server (Dec 16)

**Files:**
- Modify: `manifest.yml` (`rovo:mcp` key `decision-ledger-mcp`, `tools` = the five action keys from Task 12; `app.rovo` metadata per docs)
- Create: `demo/claude-code/CLAUDE.md`, section "MCP" in `docs/JUDGES.md`

**Interfaces:**
- Consumes: Task 12 actions unchanged.

- [ ] **Step 1:** Deploy; as site admin enable the app's tools (Atlassian Administration → Apps → Sites → Connected apps).
- [ ] **Step 2:** `claude mcp add --transport http decision-ledger https://mcp.atlassian.com/forge/<appId>`; `/mcp` to authenticate. Verify: in Claude Code, "Before I add a GraphQL resolver, check our team decisions" calls a Decision Ledger tool and cites the ADR.
- [ ] **Step 3:** Write `demo/claude-code/CLAUDE.md` telling the coding agent to consult Decision Ledger before architectural changes (used in the video), and the MCP section of `docs/JUDGES.md`.
- [ ] **Step 4:** Commit `feat: expose Decision Ledger as MCP server`.

### Task 14: Teamwork Graph (Dec 17)

**Files:**
- Create: `src/atlassian/twg.ts`
- Modify: `manifest.yml` (`graph:connector`; TWG read scopes incl. `read:graph:user:atlassian`, `read:graph:issue:jira`, `read:graph:page:confluence`), `src/handlers/resolvers.ts` (fill `people` per conflict), `src/frontend/components/ConflictCard.tsx` ("People to loop in"), handler wiring so `Deps.graph = createTwgPort()`
- Test: `tests/atlassian/twg.test.ts`

**Interfaces:**
- Produces: `createTwgPort(): GraphPort` in `src/atlassian/twg.ts`; `toGraphObject(d: Decision): unknown` (pure mapping to the chosen connector object type).

- [ ] **Step 1:** Read the connector object-type reference and the curated query catalogue; choose the object type for a decision (expected `atlassian:document`) and a curated query that returns users related to an issue/page. Record the choice in spec §5.2.
- [ ] **Step 2:** Tests: `toGraphObject` includes title, statement, `sourceUrl`, and links to the source id; `getIssuePanel` fills `people` from a fake `GraphPort`.
- [ ] **Step 3:** Run → FAIL. Implement. Run → PASS.
- [ ] **Step 4:** Deploy; confirm a decision; verify the object is readable via TWG; verify a conflict card shows "People to loop in". If write is unavailable on the site, make `publishDecision` a no-op (cut #2) and keep the read.
- [ ] **Step 5:** Commit `feat: Teamwork Graph publishing and people to loop in`.

### Task 15: Hardening, judge path, end-to-end run (Dec 18)

**Files:**
- Create: `docs/JUDGES.md` (complete), `README.md`
- Modify: any file with defects found

- [ ] **Step 1:** `npx vitest run` → all PASS; `npx tsc --noEmit` → no errors; `forge lint` → no errors.
- [ ] **Step 2:** On a **second, clean** dev site: install via the distribution link and follow `docs/JUDGES.md` literally (install, Forge LLM consent, enable MCP tools, Load demo data, create the GraphQL issue, Rovo question, Claude Code check, supersede). Every step must work without developer help; fix anything that doesn't.
- [ ] **Step 3:** Check `forge logs` for errors during the run and the LLM call count against the quota.
- [ ] **Step 4:** Commit `docs: judge instructions` plus fixes.

### Task 16: Marketplace submission (Dec 18–19) — fourth cut if behind

- [ ] **Step 1:** `forge deploy -e production`; create the installation link (Developer Console → Distribution → sharing).
- [ ] **Step 2:** Prepare listing: name, tagline, description, 3–5 screenshots, logo, privacy policy page, support contact, data-handling answers (data in Forge SQL, LLM via Forge LLM, no egress).
- [ ] **Step 3:** Submit the listing; save the Marketplace review ticket link in `docs/SUBMISSION.md`.

### Task 17: Video and Devpost submission (Dec 20–22, not cuttable)

- [ ] **Step 1:** Script (≤ 4:30): problem (20s) → scan fills ledger + confirm (40s) → GraphQL conflict in Jira with TWG people (60s) → Rovo answer (30s) → Claude Code via MCP (50s) → supersede flow (30s) → architecture + bonuses (30s) → impact close (10s).
- [ ] **Step 2:** Record on the clean site; edit; upload to YouTube as **Public**; verify length < 5:00.
- [ ] **Step 3:** Devpost form: category Apps for Software Teams; bonuses Rovo, MCP, TWG, Marketplace (with ticket link); installation link + `docs/JUDGES.md` content; technical explanation listing modules used (`rovo:agent`, `action`, `rovo:mcp`, `graph:connector`, TWG API, Forge SQL, Forge LLM, triggers, queue).
- [ ] **Step 4:** Submit by 2026-12-22 18:00 GMT+5; open the public project page and verify the video plays and links work.
