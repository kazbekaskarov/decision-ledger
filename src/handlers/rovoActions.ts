import { buildConflictPrompt, parseConflictVerdicts } from '../core/conflict';
import { canCallLlm, recordLlmCall } from '../core/guard';
import type { Deps } from '../core/ports';
import { selectRelevant } from '../core/prefilter';
import { tokenize } from '../core/text';
import type { Decision, DecisionStatus, SourceDoc } from '../core/types';
import type { VisibilityFilter } from '../core/visibility';

/** Rovo action inputs: the action's declared inputs plus Forge's `context`. */
export type ActionPayload = Record<string, unknown> & { context?: unknown };

const SEARCH_LIMIT = 10;
const SEARCH_POOL = 500;
const CONFLICT_LIST_LIMIT = 20;
const MAX_TEXT_CHARS = 8000;
const MAX_FIELD_CHARS = 2000;
const CHECK_MAX_TOKENS = 1500;
const STATUSES: readonly DecisionStatus[] = ['candidate', 'active', 'superseded', 'rejected'];

function requiredString(value: unknown, name: string, max = MAX_FIELD_CHARS): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`Missing ${name}`);
  return value.trim().slice(0, max);
}

function optionalString(value: unknown, max = MAX_FIELD_CHARS): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim().slice(0, max) : undefined;
}

/** Compact, citable view of a decision: every item carries its source link and quote. */
function cite(d: Decision) {
  return {
    id: d.id,
    title: d.title,
    statement: d.statement,
    rationale: d.rationale,
    status: d.status,
    decidedAt: d.decidedAt,
    sourceUrl: d.sourceUrl,
    quote: d.sourceExcerpt,
  };
}

/** Default search statuses, in the order results are shown: what holds now, then what awaits review, then history. */
const SEARCH_STATUS_ORDER: readonly DecisionStatus[] = ['active', 'candidate', 'superseded'];

function rankByQuery(query: string, decisions: Decision[]): Decision[] {
  const queryTokens = tokenize(query);
  const statusRank = (d: Decision) => SEARCH_STATUS_ORDER.indexOf(d.status);
  return decisions
    .map((d) => {
      let score = 0;
      for (const t of tokenize(`${d.title} ${d.statement} ${d.tags.join(' ')}`)) if (queryTokens.has(t)) score++;
      return { d, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => statusRank(a.d) - statusRank(b.d) || b.score - a.score)
    .map((x) => x.d);
}

export async function searchDecisions(payload: ActionPayload, accountId: string, deps: Deps, visible: VisibilityFilter): Promise<string> {
  const query = requiredString(payload.query, 'query', 500);
  const requested = STATUSES.find((s) => s === optionalString(payload.status)?.toLowerCase());
  const pool = await deps.decisions.list({ status: requested ? [requested] : [...SEARCH_STATUS_ORDER], limit: SEARCH_POOL });
  const ranked = rankByQuery(query, pool);
  const shown: Decision[] = [];
  for (const d of ranked) {
    if (shown.length >= SEARCH_LIMIT) break;
    if ((await visible(accountId, [d])).length > 0) shown.push(d);
  }
  return JSON.stringify({ decisions: shown.map(cite) });
}

export async function getDecisionForRovo(payload: ActionPayload, accountId: string, deps: Deps, visible: VisibilityFilter): Promise<string> {
  const decision = await deps.decisions.get(requiredString(payload.id, 'id', 100));
  if (!decision || (await visible(accountId, [decision])).length === 0) return JSON.stringify({ found: false });
  const replaces = decision.supersedes ? await deps.decisions.get(decision.supersedes) : null;
  const replacedBy = decision.supersededBy ? await deps.decisions.get(decision.supersededBy) : null;
  const related = await visible(accountId, [replaces, replacedBy].filter((d): d is Decision => d !== null));
  const pick = (d: Decision | null) => (d && related.includes(d) ? cite(d) : null);
  return JSON.stringify({ decision: cite(decision), replaces: pick(replaces), replacedBy: pick(replacedBy) });
}

/** Open conflicts on Jira issues (optionally of one project) whose decision the caller can see. */
export async function listOpenConflictsForRovo(payload: ActionPayload, accountId: string, deps: Deps, visible: VisibilityFilter): Promise<string> {
  const projectKey = optionalString(payload.projectKey, 20)?.toUpperCase();
  const result = [];
  for (const conflict of await deps.conflicts.listOpen()) {
    if (result.length >= CONFLICT_LIST_LIMIT) break;
    const decision = await deps.decisions.get(conflict.decisionId);
    if (!decision || decision.status !== 'active') continue;
    if (projectKey && !conflict.targetId.startsWith(`${projectKey}-`)) continue;
    if ((await visible(accountId, [decision])).length === 0) continue;
    result.push({
      target: conflict.targetId,
      targetUrl: conflict.targetUrl,
      targetQuote: conflict.targetExcerpt,
      explanation: conflict.explanation,
      decision: cite(decision),
    });
  }
  return JSON.stringify({ conflicts: result });
}

/** Checks ad-hoc text against visible active decisions. Nothing is stored except the LLM usage count. */
export async function checkTextForConflicts(payload: ActionPayload, accountId: string, deps: Deps, visible: VisibilityFilter): Promise<string> {
  const text = requiredString(payload.text, 'text', MAX_TEXT_CHARS);
  const doc: SourceDoc = { type: 'manual', id: 'rovo-check', url: '', title: 'Text from Rovo chat', text, updatedAt: deps.now().toISOString() };
  const active = await visible(accountId, await deps.decisions.list({ status: ['active'] }));
  const relevant = selectRelevant(text, active);
  if (relevant.length === 0) return JSON.stringify({ conflicts: [], checkedDecisions: 0 });
  if (!(await canCallLlm(deps))) return JSON.stringify({ quotaExceeded: true });

  await recordLlmCall(deps);
  const raw = await deps.llm.complete({ ...buildConflictPrompt(doc, relevant), model: 'large', maxTokens: CHECK_MAX_TOKENS });
  const byId = new Map(relevant.map((d) => [d.id, d]));
  const conflicts = parseConflictVerdicts(raw, text, [...byId.keys()]).map((v) => ({
    kind: v.kind,
    explanation: v.explanation,
    textQuote: v.targetExcerpt,
    decision: cite(byId.get(v.decisionId)!),
  }));
  return JSON.stringify({ conflicts, checkedDecisions: relevant.length });
}

function httpUrl(value: unknown): string {
  const raw = optionalString(value, 2048);
  try {
    const url = raw ? new URL(raw) : null;
    if (url && (url.protocol === 'https:' || url.protocol === 'http:')) return url.toString();
  } catch {
    // fall through to the error below
  }
  throw new Error('Invalid sourceUrl: give the http(s) link where the decision was made');
}

/** Records a decision stated in chat as a candidate; a person confirms it in the ledger. */
export async function proposeDecision(payload: ActionPayload, accountId: string, deps: Deps): Promise<string> {
  const statement = requiredString(payload.statement, 'statement');
  const sourceUrl = httpUrl(payload.sourceUrl);
  const now = deps.now().toISOString();
  const decision = await deps.decisions.insert({
    title: statement.length > 80 ? `${statement.slice(0, 77)}...` : statement,
    statement,
    rationale: optionalString(payload.rationale) ?? null,
    status: 'candidate',
    sourceType: 'manual',
    sourceId: `manual:${now}`,
    sourceUrl,
    sourceExcerpt: statement,
    scopeProjectKey: null,
    scopeSpaceKey: null,
    tags: [],
    decidedBy: accountId,
    decidedAt: now,
    confirmedBy: null,
    confirmedAt: null,
    supersededBy: null,
    supersedes: null,
    confidence: null,
  });
  return JSON.stringify({ decision: cite(decision), next: 'Saved as a candidate. Confirm it on the Decision Ledger project page.' });
}
