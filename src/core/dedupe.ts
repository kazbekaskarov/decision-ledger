import { DUPLICATE_THRESHOLD } from '../config';
import { normalize, tokenize } from './text';
import type { Decision } from './types';

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared++;
  return shared / (a.size + b.size - shared);
}

export function findDuplicate(statement: string, existing: Decision[]): Decision | null {
  const tokens = tokenize(statement);
  let best: Decision | null = null;
  let bestScore = 0;
  for (const decision of existing) {
    if (decision.status === 'rejected') continue;
    const score = jaccard(tokens, tokenize(decision.statement));
    if (score > bestScore) {
      best = decision;
      bestScore = score;
    }
  }
  return bestScore >= DUPLICATE_THRESHOLD ? best : null;
}

const EXCERPT_OVERLAP_THRESHOLD = 0.5;

/** True when two quotes point at the same passage: one contains the other, or they share most words. */
export function excerptsOverlap(a: string, b: string): boolean {
  const na = normalize(a).toLowerCase();
  const nb = normalize(b).toLowerCase();
  if (!na || !nb) return false;
  if (na.includes(nb) || nb.includes(na)) return true;
  return jaccard(tokenize(na), tokenize(nb)) >= EXCERPT_OVERLAP_THRESHOLD;
}
