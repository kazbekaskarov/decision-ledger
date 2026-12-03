import { clipTitle } from '../text';
import { excerptsOverlap } from '../dedupe';
import { buildConflictPrompt, parseConflictVerdicts, type Verdict } from '../conflict';
import { canCallLlm, recordLlmCall } from '../guard';
import type { Deps } from '../ports';
import { selectRelevant } from '../prefilter';
import type { Conflict, Decision, SourceDoc } from '../types';

export interface CheckResult {
  conflicts: number;
  supersedeCandidates: number;
  skipped?: 'no-candidates' | 'quota' | 'self';
}

export type PostComment = (issueKey: string, adfBody: unknown) => Promise<void>;

const CONFLICT_MAX_TOKENS = 1500;

function target(doc: SourceDoc): { targetType: Conflict['targetType']; targetId: string } {
  if (doc.type === 'confluence_page' || doc.type === 'confluence_decision_item') {
    return { targetType: 'confluence_page', targetId: doc.id };
  }
  return { targetType: 'jira_issue', targetId: doc.parentIssueKey ?? doc.id };
}

function spaceKeysForProject(map: Record<string, string>, projectKey?: string): string[] {
  if (!projectKey) return [];
  return Object.entries(map)
    .filter(([, project]) => project === projectKey)
    .map(([space]) => space);
}

export function conflictCommentAdf(decision: Decision, verdict: Verdict): unknown {
  return {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Decision Ledger: this may contradict an active decision — ' },
          { type: 'text', text: decision.title, marks: [{ type: 'link', attrs: { href: decision.sourceUrl } }] },
        ],
      },
      { type: 'blockquote', content: [{ type: 'paragraph', content: [{ type: 'text', text: decision.sourceExcerpt }] }] },
      { type: 'paragraph', content: [{ type: 'text', text: verdict.explanation }] },
    ],
  };
}

export async function checkSource(doc: SourceDoc, deps: Deps, postComment?: PostComment): Promise<CheckResult> {
  if (doc.authorAccountId && doc.authorAccountId === deps.appAccountId) {
    return { conflicts: 0, supersedeCandidates: 0, skipped: 'self' };
  }

  const settings = await deps.settings.get();
  const active = await deps.decisions.list({ status: ['active'] });
  const pool = active.filter((d) => d.sourceId !== doc.id);
  const relevant = selectRelevant(`${doc.title} ${doc.text}`, pool, undefined, {
    projectKey: doc.projectKey,
    spaceKeys: doc.spaceKey ? [doc.spaceKey] : spaceKeysForProject(settings.spaceProjectMap, doc.projectKey),
  });
  if (relevant.length === 0) return { conflicts: 0, supersedeCandidates: 0, skipped: 'no-candidates' };
  if (!(await canCallLlm(deps))) return { conflicts: 0, supersedeCandidates: 0, skipped: 'quota' };

  await recordLlmCall(deps);
  const raw = await deps.llm.complete({ ...buildConflictPrompt(doc, relevant), model: 'large', maxTokens: CONFLICT_MAX_TOKENS });
  const verdicts = parseConflictVerdicts(raw, doc.text, relevant.map((d) => d.id));
  const byId = new Map(relevant.map((d) => [d.id, d]));
  const { targetType, targetId } = target(doc);

  let conflicts = 0;
  let supersedeCandidates = 0;
  for (const verdict of verdicts) {
    const decision = byId.get(verdict.decisionId)!;
    if (verdict.kind === 'conflict') {
      // Rows opened before the open_key migration have no key, so the index alone does not cover them.
      const open = await deps.conflicts.listForTarget(targetType, targetId, 'open');
      if (open.some((c) => c.decisionId === decision.id)) continue;
      const saved = await deps.conflicts.insertIfNoOpen({
        decisionId: decision.id,
        targetType,
        targetId,
        targetUrl: doc.url,
        explanation: verdict.explanation,
        targetExcerpt: verdict.targetExcerpt,
        status: 'open',
        resolvedBy: null,
      });
      if (!saved) continue;
      conflicts++;
      if (settings.autoComment && postComment && targetType === 'jira_issue') {
        await postComment(targetId, conflictCommentAdf(decision, verdict));
      }
    } else {
      const existing = await deps.decisions.list({ status: ['candidate'], sourceId: doc.id });
      if (existing.some((d) => d.supersedes === decision.id)) continue;
      const sameQuote = existing.find((d) => d.supersedes === null && excerptsOverlap(d.sourceExcerpt, verdict.targetExcerpt));
      if (sameQuote) {
        // Extraction already found this decision here; mark it as the replacement rather than adding a twin.
        await deps.decisions.update(sameQuote.id, { supersedes: decision.id });
        supersedeCandidates++;
        continue;
      }
      await deps.decisions.insert({
        title: clipTitle(`Revised: ${decision.title}`),
        statement: verdict.explanation,
        rationale: null,
        status: 'candidate',
        sourceType: doc.type,
        sourceId: doc.id,
        sourceUrl: doc.url,
        sourceExcerpt: verdict.targetExcerpt,
        scopeProjectKey: doc.projectKey ?? null,
        scopeSpaceKey: doc.spaceKey ?? null,
        tags: decision.tags,
        decidedBy: doc.authorAccountId ?? null,
        decidedAt: doc.updatedAt,
        confirmedBy: null,
        confirmedAt: null,
        supersededBy: null,
        supersedes: decision.id,
        confidence: verdict.confidence,
      });
      supersedeCandidates++;
    }
  }
  return { conflicts, supersedeCandidates };
}
