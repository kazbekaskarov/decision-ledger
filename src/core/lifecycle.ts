import { clipTitle } from './text';
import type { Deps } from './ports';
import type { Conflict, Decision, NewDecision } from './types';

export class InvalidTransition extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidTransition';
  }
}

async function load(id: string, deps: Deps): Promise<Decision> {
  const decision = await deps.decisions.get(id);
  if (!decision) throw new InvalidTransition(`Decision ${id} not found`);
  return decision;
}

async function loadConflict(id: string, deps: Deps): Promise<Conflict> {
  const conflict = await deps.conflicts.get(id);
  if (!conflict) throw new InvalidTransition(`Conflict ${id} not found`);
  return conflict;
}

async function publish(decision: Decision, deps: Deps): Promise<void> {
  if (!deps.graph) return;
  try {
    await deps.graph.publishDecision(decision);
  } catch (error) {
    console.error('[decision-ledger] Teamwork Graph publish failed', error);
  }
}

export async function confirmDecision(id: string, accountId: string, deps: Deps): Promise<Decision> {
  const decision = await load(id, deps);
  if (decision.status !== 'candidate') {
    throw new InvalidTransition(`Only candidates can be confirmed (decision is ${decision.status})`);
  }
  const confirmed = await deps.decisions.update(id, {
    status: 'active',
    confirmedBy: accountId,
    confirmedAt: deps.now().toISOString(),
  });

  if (confirmed.supersedes) {
    const old = await deps.decisions.get(confirmed.supersedes);
    if (old && old.status === 'active') {
      await deps.decisions.update(old.id, { status: 'superseded', supersededBy: confirmed.id });
      for (const conflict of await deps.conflicts.listForDecision(old.id, 'open')) {
        await deps.conflicts.update(conflict.id, { status: 'dismissed', resolvedBy: accountId });
      }
    }
  }

  await publish(confirmed, deps);
  return confirmed;
}

export async function rejectDecision(id: string, accountId: string, deps: Deps): Promise<Decision> {
  const decision = await load(id, deps);
  if (decision.status !== 'candidate') {
    throw new InvalidTransition(`Only candidates can be rejected (decision is ${decision.status})`);
  }
  return deps.decisions.update(id, { status: 'rejected', confirmedBy: accountId, confirmedAt: deps.now().toISOString() });
}

export async function editDecision(
  id: string,
  patch: Pick<Partial<NewDecision>, 'title' | 'statement' | 'rationale' | 'tags'>,
  _accountId: string,
  deps: Deps,
): Promise<Decision> {
  await load(id, deps);
  const allowed: Partial<NewDecision> = {};
  if (patch.title !== undefined) allowed.title = clipTitle(patch.title);
  if (patch.statement !== undefined) allowed.statement = patch.statement;
  if (patch.rationale !== undefined) allowed.rationale = patch.rationale;
  if (patch.tags !== undefined) allowed.tags = patch.tags.slice(0, 5);
  return deps.decisions.update(id, allowed);
}

export async function supersedeDecision(
  oldId: string,
  statement: string,
  accountId: string,
  deps: Deps,
): Promise<Decision> {
  const old = await load(oldId, deps);
  if (old.status !== 'active') {
    throw new InvalidTransition(`Only active decisions can be superseded (decision is ${old.status})`);
  }
  const candidate = await deps.decisions.insert({
    title: clipTitle(statement),
    statement,
    rationale: null,
    status: 'candidate',
    sourceType: 'manual',
    sourceId: `manual:${old.id}`,
    sourceUrl: old.sourceUrl,
    sourceExcerpt: statement,
    scopeProjectKey: old.scopeProjectKey,
    scopeSpaceKey: old.scopeSpaceKey,
    tags: old.tags,
    decidedBy: accountId,
    decidedAt: deps.now().toISOString(),
    confirmedBy: null,
    confirmedAt: null,
    supersededBy: null,
    supersedes: old.id,
    confidence: null,
  });
  return confirmDecision(candidate.id, accountId, deps);
}

export async function dismissConflict(id: string, accountId: string, deps: Deps): Promise<Conflict> {
  await loadConflict(id, deps);
  return deps.conflicts.update(id, { status: 'dismissed', resolvedBy: accountId });
}

export async function acceptConflictAsChange(id: string, accountId: string, deps: Deps): Promise<Decision> {
  const conflict = await loadConflict(id, deps);
  const old = await load(conflict.decisionId, deps);
  await deps.conflicts.update(id, { status: 'accepted_as_change', resolvedBy: accountId });
  return deps.decisions.insert({
    title: clipTitle(`Revised: ${old.title}`),
    statement: conflict.targetExcerpt,
    rationale: conflict.explanation,
    status: 'candidate',
    sourceType: conflict.targetType === 'jira_issue' ? 'jira_issue' : 'confluence_page',
    sourceId: conflict.targetId,
    sourceUrl: conflict.targetUrl,
    sourceExcerpt: conflict.targetExcerpt,
    scopeProjectKey: old.scopeProjectKey,
    scopeSpaceKey: old.scopeSpaceKey,
    tags: old.tags,
    decidedBy: accountId,
    decidedAt: deps.now().toISOString(),
    confirmedBy: null,
    confirmedAt: null,
    supersededBy: null,
    supersedes: old.id,
    confidence: null,
  });
}
