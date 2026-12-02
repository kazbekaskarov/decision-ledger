import { describe, expect, it, vi } from 'vitest';
import {
  InvalidTransition,
  acceptConflictAsChange,
  confirmDecision,
  dismissConflict,
  editDecision,
  rejectDecision,
  supersedeDecision,
} from '../../src/core/lifecycle';
import { createMemoryDeps } from '../../src/storage/memory';
import type { Deps, GraphPort } from '../../src/core/ports';
import type { NewDecision } from '../../src/core/types';
import { makeDecision } from '../helpers';

const NOW = new Date('2026-12-05T09:00:00Z');

async function insert(deps: Deps, overrides: Partial<NewDecision> = {}) {
  const { id: _i, createdAt: _c, ...base } = makeDecision();
  return deps.decisions.insert({ ...base, ...overrides });
}

async function openConflict(deps: Deps, decisionId: string) {
  return deps.conflicts.insert({
    decisionId,
    targetType: 'jira_issue',
    targetId: 'ACME-7',
    targetUrl: 'https://example.atlassian.net/browse/ACME-7',
    explanation: 'Adds GraphQL',
    targetExcerpt: 'Add GraphQL endpoint for reports',
    status: 'open',
    resolvedBy: null,
  });
}

function graphSpy(fail = false): GraphPort & { published: string[] } {
  const published: string[] = [];
  return {
    published,
    async publishDecision(d) {
      if (fail) throw new Error('TWG down');
      published.push(d.id);
    },
    async peopleToLoopIn() {
      return [];
    },
  };
}

describe('confirmDecision', () => {
  it('activates a candidate and records who confirmed it', async () => {
    const graph = graphSpy();
    const deps = createMemoryDeps({ now: () => NOW, graph });
    const c = await insert(deps, { status: 'candidate' });
    const confirmed = await confirmDecision(c.id, 'user-1', deps);
    expect(confirmed.status).toBe('active');
    expect(confirmed.confirmedBy).toBe('user-1');
    expect(confirmed.confirmedAt).toBe(NOW.toISOString());
    expect(graph.published).toEqual([c.id]);
  });

  it('supersedes the old decision and dismisses its open conflicts', async () => {
    const deps = createMemoryDeps({ now: () => NOW });
    const old = await insert(deps, { status: 'active' });
    const conflict = await openConflict(deps, old.id);
    const replacement = await insert(deps, { status: 'candidate', supersedes: old.id, statement: 'We adopt GraphQL for reports only.' });

    await confirmDecision(replacement.id, 'user-1', deps);

    const oldNow = await deps.decisions.get(old.id);
    expect(oldNow?.status).toBe('superseded');
    expect(oldNow?.supersededBy).toBe(replacement.id);
    expect((await deps.conflicts.get(conflict.id))?.status).toBe('dismissed');
  });

  it('still confirms when publishing to the graph fails', async () => {
    const deps = createMemoryDeps({ graph: graphSpy(true) });
    const c = await insert(deps, { status: 'candidate' });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await confirmDecision(c.id, 'user-1', deps)).status).toBe('active');
  });

  it('refuses to confirm a rejected decision', async () => {
    const deps = createMemoryDeps();
    const c = await insert(deps, { status: 'rejected' });
    await expect(confirmDecision(c.id, 'user-1', deps)).rejects.toBeInstanceOf(InvalidTransition);
  });
});

describe('rejectDecision', () => {
  it('rejects a candidate', async () => {
    const deps = createMemoryDeps();
    const c = await insert(deps, { status: 'candidate' });
    expect((await rejectDecision(c.id, 'user-1', deps)).status).toBe('rejected');
  });

  it('refuses to reject an active decision', async () => {
    const deps = createMemoryDeps();
    const a = await insert(deps, { status: 'active' });
    await expect(rejectDecision(a.id, 'user-1', deps)).rejects.toBeInstanceOf(InvalidTransition);
  });
});

describe('editDecision', () => {
  it('updates only the editable fields', async () => {
    const deps = createMemoryDeps();
    const c = await insert(deps, { status: 'candidate' });
    const edited = await editDecision(c.id, { title: 'Clearer', tags: ['api'] }, 'user-1', deps);
    expect(edited.title).toBe('Clearer');
    expect(edited.status).toBe('candidate');
  });
});

describe('supersedeDecision', () => {
  it('creates an active replacement and supersedes the old one', async () => {
    const deps = createMemoryDeps({ now: () => NOW });
    const old = await insert(deps, { status: 'active' });
    const next = await supersedeDecision(old.id, 'GraphQL is allowed for internal reporting.', 'user-2', deps);
    expect(next.status).toBe('active');
    expect(next.supersedes).toBe(old.id);
    expect(next.sourceType).toBe('manual');
    expect((await deps.decisions.get(old.id))?.status).toBe('superseded');
  });
});

describe('conflict actions', () => {
  it('dismissConflict marks it dismissed with the resolver', async () => {
    const deps = createMemoryDeps();
    const d = await insert(deps);
    const c = await openConflict(deps, d.id);
    const result = await dismissConflict(c.id, 'user-1', deps);
    expect(result.status).toBe('dismissed');
    expect(result.resolvedBy).toBe('user-1');
  });

  it('acceptConflictAsChange closes the conflict and opens a superseding candidate', async () => {
    const deps = createMemoryDeps();
    const d = await insert(deps);
    const c = await openConflict(deps, d.id);
    const candidate = await acceptConflictAsChange(c.id, 'user-1', deps);
    expect((await deps.conflicts.get(c.id))?.status).toBe('accepted_as_change');
    expect(candidate.status).toBe('candidate');
    expect(candidate.supersedes).toBe(d.id);
    expect(candidate.sourceId).toBe('ACME-7');
    expect(candidate.sourceUrl).toBe('https://example.atlassian.net/browse/ACME-7');
    expect(candidate.sourceExcerpt).toBe('Add GraphQL endpoint for reports');
  });
});
