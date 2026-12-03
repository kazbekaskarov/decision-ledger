import { PERMISSION_CACHE_MS } from '../config';
import type { Decision, SourceType } from './types';

export interface SourceAccessChecker {
  canView(accountId: string, type: SourceType, sourceId: string): Promise<boolean>;
}

export type VisibilityFilter = (accountId: string, decisions: Decision[]) => Promise<Decision[]>;

/**
 * Returns a filter that keeps only decisions whose source the account can open.
 * Answers are cached per (account, source) for PERMISSION_CACHE_MS; a failing check counts as "not visible".
 */
export function createVisibilityFilter(
  checker: SourceAccessChecker,
  now: () => number = Date.now,
): VisibilityFilter {
  const cache = new Map<string, { visible: boolean; at: number }>();

  async function canView(accountId: string, type: SourceType, sourceId: string): Promise<boolean> {
    const key = `${accountId}|${type}|${sourceId}`;
    const hit = cache.get(key);
    if (hit && now() - hit.at < PERMISSION_CACHE_MS) return hit.visible;
    let visible = false;
    try {
      visible = await checker.canView(accountId, type, sourceId);
    } catch (error) {
      console.warn('[decision-ledger] access check failed; hiding source', type, sourceId, error instanceof Error ? error.message : error);
      visible = false;
    }
    cache.set(key, { visible, at: now() });
    return visible;
  }

  return async (accountId, decisions) => {
    const result: Decision[] = [];
    for (const decision of decisions) {
      if (await canView(accountId, decision.sourceType, decision.sourceId)) result.push(decision);
    }
    return result;
  };
}
