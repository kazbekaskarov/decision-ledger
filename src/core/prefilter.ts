import { PREFILTER_TOP_N } from '../config';
import { tokenize } from './text';
import type { Decision } from './types';

export interface RelevanceBoost {
  projectKey?: string;
  spaceKeys?: string[];
}

/** Cheap lexical pre-filter so the LLM only sees the few active decisions that could plausibly conflict. */
export function selectRelevant(
  text: string,
  decisions: Decision[],
  topN: number = PREFILTER_TOP_N,
  boost?: RelevanceBoost,
): Decision[] {
  const textTokens = tokenize(text);
  const scored: Array<{ decision: Decision; score: number }> = [];
  for (const decision of decisions) {
    if (decision.status !== 'active') continue;
    const decisionTokens = tokenize(`${decision.title} ${decision.statement} ${decision.tags.join(' ')}`);
    let overlap = 0;
    for (const token of decisionTokens) if (textTokens.has(token)) overlap++;
    if (overlap === 0) continue;
    const inScope =
      (boost?.projectKey !== undefined && decision.scopeProjectKey === boost.projectKey) ||
      (decision.scopeSpaceKey !== null && (boost?.spaceKeys ?? []).includes(decision.scopeSpaceKey));
    scored.push({ decision, score: overlap + (inScope ? 1 : 0) });
  }
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, topN)
    .map((s) => s.decision);
}
