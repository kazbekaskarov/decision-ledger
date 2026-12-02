import type { DecisionFilter, Deps, Person } from '../core/ports';
import type { Conflict, Decision } from '../core/types';
import type { VisibilityFilter } from '../core/visibility';

export interface PanelConflict extends Conflict {
  decision: Decision;
  people: Person[];
}

export interface PanelData {
  conflicts: PanelConflict[];
  candidates: Decision[];
}

async function people(conflict: Conflict, decision: Decision, deps: Deps): Promise<Person[]> {
  if (!deps.graph) return [];
  try {
    return await deps.graph.peopleToLoopIn(conflict, decision);
  } catch (error) {
    console.error('[decision-ledger] peopleToLoopIn failed', error);
    return [];
  }
}

/** Data for the Jira issue panel / Confluence byline: open conflicts on this target and candidates found in it. */
export async function getPanelData(
  targetType: Conflict['targetType'],
  targetId: string,
  accountId: string,
  deps: Deps,
  visible: VisibilityFilter,
): Promise<PanelData> {
  const open = await deps.conflicts.listForTarget(targetType, targetId, 'open');
  const conflicts: PanelConflict[] = [];
  for (const conflict of open) {
    const decision = await deps.decisions.get(conflict.decisionId);
    if (!decision || decision.status !== 'active') continue;
    if ((await visible(accountId, [decision])).length === 0) continue;
    conflicts.push({ ...conflict, decision, people: await people(conflict, decision, deps) });
  }

  const candidates = (await deps.decisions.list({ status: ['candidate'] })).filter(
    (d) => d.sourceId === targetId || d.sourceId.startsWith(`${targetId}#`),
  );
  return { conflicts, candidates: await visible(accountId, candidates) };
}

export async function listDecisionsPage(
  filter: DecisionFilter,
  accountId: string,
  deps: Deps,
  visible: VisibilityFilter,
): Promise<{ items: Decision[]; total: number }> {
  const [items, total] = await Promise.all([deps.decisions.list(filter), deps.decisions.count(filter)]);
  return { items: await visible(accountId, items), total };
}

export async function getDecisionDetail(
  id: string,
  accountId: string,
  deps: Deps,
  visible: VisibilityFilter,
): Promise<{ decision: Decision; history: Decision[]; openConflicts: Conflict[] } | null> {
  const decision = await deps.decisions.get(id);
  if (!decision || (await visible(accountId, [decision])).length === 0) return null;

  const seen = new Set<string>([decision.id]);
  const older: Decision[] = [];
  let cursor = decision;
  while (cursor.supersedes && !seen.has(cursor.supersedes)) {
    const prev = await deps.decisions.get(cursor.supersedes);
    if (!prev) break;
    seen.add(prev.id);
    older.unshift(prev);
    cursor = prev;
  }
  const newer: Decision[] = [];
  cursor = decision;
  while (cursor.supersededBy && !seen.has(cursor.supersededBy)) {
    const next = await deps.decisions.get(cursor.supersededBy);
    if (!next) break;
    seen.add(next.id);
    newer.push(next);
    cursor = next;
  }

  return {
    decision,
    history: await visible(accountId, [...older, decision, ...newer]),
    openConflicts: await deps.conflicts.listForDecision(decision.id, 'open'),
  };
}
