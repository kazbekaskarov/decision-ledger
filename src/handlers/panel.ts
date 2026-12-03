import type { DecisionFilter, Deps, Person } from '../core/ports';
import type { Conflict, Decision } from '../core/types';
import type { VisibilityFilter } from '../core/visibility';

export interface PanelConflict extends Conflict {
  decision: Decision;
  people: Person[];
}

export interface PanelCandidate extends Decision {
  /** Title of the active decision this candidate would replace when confirmed, if any. */
  replacesTitle: string | null;
}

export interface PanelData {
  conflicts: PanelConflict[];
  candidates: PanelCandidate[];
  /** Active decisions whose source is this issue/page (or one of its comments). */
  recorded: Decision[];
}

function fromTarget(d: Decision, targetId: string): boolean {
  return d.sourceId === targetId || d.sourceId.startsWith(`${targetId}#`);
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

  const own = (await deps.decisions.list({ status: ['candidate', 'active'] })).filter((d) => fromTarget(d, targetId));
  const candidates: PanelCandidate[] = [];
  for (const d of await visible(accountId, own.filter((x) => x.status === 'candidate'))) {
    const replaced = d.supersedes ? await deps.decisions.get(d.supersedes) : null;
    const canSee = replaced ? (await visible(accountId, [replaced])).length > 0 : false;
    candidates.push({ ...d, replacesTitle: canSee && replaced ? replaced.title : null });
  }
  const recorded = await visible(accountId, own.filter((x) => x.status === 'active'));
  return { conflicts, candidates, recorded };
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
