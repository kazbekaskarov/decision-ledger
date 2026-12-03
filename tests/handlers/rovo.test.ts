import { describe, expect, it } from 'vitest';
import {
  checkTextForConflicts,
  getDecisionForRovo,
  listOpenConflictsForRovo,
  proposeDecision,
  searchDecisions,
} from '../../src/handlers/rovoActions';
import { createMemoryDeps } from '../../src/storage/memory';
import type { Deps } from '../../src/core/ports';
import type { NewDecision } from '../../src/core/types';
import type { VisibilityFilter } from '../../src/core/visibility';
import { makeDecision } from '../helpers';
import { FakeLlm } from '../fakes';

const hideSecret: VisibilityFilter = async (_a, ds) => ds.filter((d) => d.sourceId !== 'secret');

async function add(deps: Deps, o: Partial<NewDecision>) {
  const { id: _i, createdAt: _c, ...base } = makeDecision();
  return deps.decisions.insert({ ...base, ...o });
}

describe('searchDecisions', () => {
  it('ranks active decisions by the words of a question and returns only visible ones with link and quote', async () => {
    const deps = createMemoryDeps();
    await add(deps, { title: 'No GraphQL', statement: 'The public API stays REST; no GraphQL.', sourceId: 'p1' });
    await add(deps, { title: 'Secret GraphQL plan', statement: 'GraphQL for partners.', sourceId: 'secret' });
    await add(deps, { title: 'Postgres', statement: 'Use Postgres for storage.', sourceId: 'p2' });

    const out = JSON.parse(await searchDecisions({ query: 'Why did we drop GraphQL?' }, 'u1', deps, hideSecret));
    expect(out.decisions.map((d: { title: string }) => d.title)).toEqual(['No GraphQL']);
    expect(out.decisions[0]).toMatchObject({ sourceUrl: expect.any(String), quote: expect.any(String), status: 'active' });
  });

  it('filters by a known status and returns at most 10', async () => {
    const deps = createMemoryDeps();
    for (let i = 0; i < 12; i++) await add(deps, { title: `GraphQL ${i}`, statement: 'graphql', status: 'superseded', sourceId: `p${i}` });
    await add(deps, { title: 'GraphQL active', statement: 'graphql', sourceId: 'pa' });
    const out = JSON.parse(await searchDecisions({ query: 'graphql', status: 'superseded' }, 'u1', deps, hideSecret));
    expect(out.decisions).toHaveLength(10);
    expect(out.decisions.every((d: { status: string }) => d.status === 'superseded')).toBe(true);
  });

  it('without a status also finds candidates and superseded decisions, active first, never rejected', async () => {
    const deps = createMemoryDeps();
    await add(deps, { title: 'GraphQL candidate', statement: 'Drop GraphQL', status: 'candidate', sourceId: 'p1' });
    await add(deps, { title: 'GraphQL rejected', statement: 'GraphQL', status: 'rejected', sourceId: 'p2' });
    await add(deps, { title: 'GraphQL active', statement: 'No GraphQL', status: 'active', sourceId: 'p3' });
    await add(deps, { title: 'GraphQL old', statement: 'GraphQL', status: 'superseded', sourceId: 'p4' });
    const out = JSON.parse(await searchDecisions({ query: 'drop graphql' }, 'u1', deps, hideSecret));
    expect(out.decisions.map((d: { title: string }) => d.title)).toEqual(['GraphQL active', 'GraphQL candidate', 'GraphQL old']);
  });

  it('rejects an empty query', async () => {
    await expect(searchDecisions({ query: ' ' }, 'u1', createMemoryDeps(), hideSecret)).rejects.toThrow('query');
  });
});

describe('getDecisionForRovo', () => {
  it('returns a visible decision and not-found for a hidden one', async () => {
    const deps = createMemoryDeps();
    const open = await add(deps, { sourceId: 'p1' });
    const hidden = await add(deps, { sourceId: 'secret' });
    expect(JSON.parse(await getDecisionForRovo({ id: open.id }, 'u1', deps, hideSecret)).decision.id).toBe(open.id);
    expect(JSON.parse(await getDecisionForRovo({ id: hidden.id }, 'u1', deps, hideSecret))).toEqual({ found: false });
  });
});

describe('listOpenConflictsForRovo', () => {
  it('lists open conflicts whose decision is visible, optionally for one project', async () => {
    const deps = createMemoryDeps();
    const shown = await add(deps, { sourceId: 'p1', scopeProjectKey: 'PAY' });
    const hidden = await add(deps, { sourceId: 'secret', scopeProjectKey: 'PAY' });
    const base = { targetType: 'jira_issue' as const, explanation: 'x', targetExcerpt: 'y', status: 'open' as const, resolvedBy: null };
    await deps.conflicts.insert({ ...base, decisionId: shown.id, targetId: 'PAY-2', targetUrl: 'https://x/browse/PAY-2' });
    await deps.conflicts.insert({ ...base, decisionId: hidden.id, targetId: 'PAY-3', targetUrl: 'https://x/browse/PAY-3' });
    await deps.conflicts.insert({ ...base, decisionId: shown.id, targetId: 'OPS-1', targetUrl: 'https://x/browse/OPS-1' });

    const out = JSON.parse(await listOpenConflictsForRovo({ projectKey: 'PAY' }, 'u1', deps, hideSecret));
    expect(out.conflicts.map((c: { target: string }) => c.target)).toEqual(['PAY-2']);
    expect(out.conflicts[0].decision).toMatchObject({ title: shown.title, sourceUrl: shown.sourceUrl });
  });
});

describe('checkTextForConflicts', () => {
  it('returns quotaExceeded without calling the LLM when the guard fails', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    await add(deps, { statement: 'We will not adopt GraphQL', sourceId: 'p1' });
    await deps.settings.set({ ...(await deps.settings.get()), autoScanEnabled: false });
    expect(JSON.parse(await checkTextForConflicts({ text: 'Add a GraphQL endpoint' }, 'u1', deps, hideSecret))).toEqual({ quotaExceeded: true });
    expect(llm.calls).toHaveLength(0);
  });

  it('reports conflicts with visible decisions only and stores nothing', async () => {
    let ids: string[] = [];
    const llm = new FakeLlm(() =>
      JSON.stringify({
        verdicts: ids.map((id) => ({ decisionId: id, kind: 'conflict', confidence: 0.95, explanation: 'Adds GraphQL', targetExcerpt: 'Add a GraphQL endpoint' })),
      }),
    );
    const deps = createMemoryDeps({ llm });
    const open = await add(deps, { statement: 'We will not adopt GraphQL', sourceId: 'p1' });
    const secret = await add(deps, { statement: 'GraphQL is banned', sourceId: 'secret' });
    ids = [open.id, secret.id];

    const out = JSON.parse(await checkTextForConflicts({ text: 'Add a GraphQL endpoint for partners' }, 'u1', deps, hideSecret));
    expect(out.conflicts).toHaveLength(1);
    expect(out.conflicts[0]).toMatchObject({ kind: 'conflict', decision: { id: open.id, sourceUrl: open.sourceUrl } });
    expect(llm.calls[0].user).not.toContain('GraphQL is banned');
    expect(await deps.conflicts.listOpen()).toEqual([]);
    expect(await deps.usage.llmCallsOn(new Date().toISOString().slice(0, 10))).toBe(1);
  });
});

describe('proposeDecision', () => {
  it('stores a manual candidate, never active', async () => {
    const deps = createMemoryDeps();
    const out = JSON.parse(
      await proposeDecision({ statement: 'Retry webhooks 5 times', rationale: 'Partners asked', sourceUrl: 'https://x/wiki/p9' }, 'u1', deps),
    );
    const stored = await deps.decisions.get(out.decision.id);
    expect(stored).toMatchObject({ status: 'candidate', sourceType: 'manual', decidedBy: 'u1', rationale: 'Partners asked', sourceUrl: 'https://x/wiki/p9' });
  });

  it('rejects a non-http source link and an empty statement', async () => {
    const deps = createMemoryDeps();
    await expect(proposeDecision({ statement: 'x', sourceUrl: 'javascript:alert(1)' }, 'u1', deps)).rejects.toThrow('sourceUrl');
    await expect(proposeDecision({ statement: '', sourceUrl: 'https://x' }, 'u1', deps)).rejects.toThrow('statement');
  });
});
