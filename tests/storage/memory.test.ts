import { describe, expect, it } from 'vitest';
import { createMemoryDeps } from '../../src/storage/memory';
import type { NewDecision } from '../../src/core/types';

function newDecision(overrides: Partial<NewDecision> = {}): NewDecision {
  return {
    title: 'No GraphQL',
    statement: 'The public API will stay REST; GraphQL will not be adopted.',
    rationale: null,
    status: 'active',
    sourceType: 'confluence_page',
    sourceId: 'p1',
    sourceUrl: 'https://example.atlassian.net/wiki/p1',
    sourceExcerpt: 'we will not adopt GraphQL',
    scopeProjectKey: 'ACME',
    scopeSpaceKey: null,
    tags: ['api'],
    decidedBy: null,
    decidedAt: null,
    confirmedBy: null,
    confirmedAt: null,
    supersededBy: null,
    supersedes: null,
    confidence: null,
    ...overrides,
  };
}

describe('memory DecisionRepo', () => {
  it('round-trips insert and get with generated id and createdAt', async () => {
    const deps = createMemoryDeps();
    const saved = await deps.decisions.insert(newDecision());
    expect(saved.id).toBeTruthy();
    expect(saved.createdAt).toBeTruthy();
    expect(await deps.decisions.get(saved.id)).toEqual(saved);
    expect(await deps.decisions.get('missing')).toBeNull();
  });

  it('filters by status and free-text query on title/statement', async () => {
    const deps = createMemoryDeps();
    await deps.decisions.insert(newDecision());
    await deps.decisions.insert(newDecision({ title: 'Postgres', statement: 'Use Postgres, not MongoDB.' }));
    await deps.decisions.insert(newDecision({ status: 'candidate', title: 'GraphQL later?' }));
    const result = await deps.decisions.list({ status: ['active'], q: 'graphql' });
    expect(result.map((d) => d.title)).toEqual(['No GraphQL']);
  });

  it('count matches list ignoring paging', async () => {
    const deps = createMemoryDeps();
    for (let i = 0; i < 5; i++) await deps.decisions.insert(newDecision({ title: `D${i}` }));
    expect(await deps.decisions.list({ limit: 2, offset: 1 })).toHaveLength(2);
    expect(await deps.decisions.count({ limit: 2, offset: 1 })).toBe(5);
  });

  it('update patches fields and returns the new value', async () => {
    const deps = createMemoryDeps();
    const saved = await deps.decisions.insert(newDecision({ status: 'candidate' }));
    const updated = await deps.decisions.update(saved.id, { status: 'active' });
    expect(updated.status).toBe('active');
    expect((await deps.decisions.get(saved.id))?.status).toBe('active');
  });
});

describe('memory ConflictRepo', () => {
  it('lists conflicts for a target filtered by status', async () => {
    const deps = createMemoryDeps();
    const base = {
      decisionId: 'd1',
      targetType: 'jira_issue' as const,
      targetId: 'ACME-2',
      targetUrl: 'https://example.atlassian.net/browse/ACME-2',
      explanation: 'Adds GraphQL',
      targetExcerpt: 'Add GraphQL endpoint',
      resolvedBy: null,
    };
    await deps.conflicts.insert({ ...base, status: 'open' });
    await deps.conflicts.insert({ ...base, status: 'dismissed' });
    expect(await deps.conflicts.listForTarget('jira_issue', 'ACME-2', 'open')).toHaveLength(1);
    expect(await deps.conflicts.listForTarget('jira_issue', 'ACME-2')).toHaveLength(2);
    expect(await deps.conflicts.listForDecision('d1', 'dismissed')).toHaveLength(1);
    expect(await deps.conflicts.listOpen()).toHaveLength(1);
  });
});

describe('memory settings, sources and usage', () => {
  it('has spec defaults and applies patches', async () => {
    const deps = createMemoryDeps();
    expect(await deps.settings.get()).toEqual({
      autoScanEnabled: true,
      autoComment: false,
      dailyLlmQuota: 200,
      spaceProjectMap: {},
    });
    expect((await deps.settings.set({ autoComment: true })).autoComment).toBe(true);
  });

  it('stores content hashes per source', async () => {
    const deps = createMemoryDeps();
    expect(await deps.sources.getHash('jira_issue', 'ACME-1')).toBeNull();
    await deps.sources.setHash('jira_issue', 'ACME-1', 'abc');
    expect(await deps.sources.getHash('jira_issue', 'ACME-1')).toBe('abc');
  });

  it('counts LLM calls per day', async () => {
    const deps = createMemoryDeps();
    expect(await deps.usage.incrementLlmCalls('2026-12-03')).toBe(1);
    expect(await deps.usage.incrementLlmCalls('2026-12-03')).toBe(2);
    expect(await deps.usage.llmCallsOn('2026-12-03')).toBe(2);
    expect(await deps.usage.llmCallsOn('2026-12-04')).toBe(0);
  });
});

describe('matchesFilter with linked spaces', () => {
  it('keeps decisions from the project or a linked space, drops others', async () => {
    const { matchesFilter } = await import('../../src/core/ports');
    const { makeDecision } = await import('../helpers');
    const filter = { projectKey: 'PAY', linkedSpaceKeys: ['ENG'] };
    expect(matchesFilter(makeDecision({ scopeProjectKey: 'PAY', scopeSpaceKey: null }), filter)).toBe(true);
    expect(matchesFilter(makeDecision({ scopeProjectKey: null, scopeSpaceKey: 'ENG' }), filter)).toBe(true);
    expect(matchesFilter(makeDecision({ scopeProjectKey: null, scopeSpaceKey: 'HR' }), filter)).toBe(false);
  });
});
