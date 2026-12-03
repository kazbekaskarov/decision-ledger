import { describe, expect, it } from 'vitest';
import { getDecisionDetail, getPanelData, listDecisionsPage } from '../../src/handlers/panel';
import { createMemoryDeps } from '../../src/storage/memory';
import type { Deps } from '../../src/core/ports';
import type { NewDecision } from '../../src/core/types';
import { makeDecision } from '../helpers';

import type { VisibilityFilter } from '../../src/core/visibility';
const allowAll: VisibilityFilter = async (_a, ds) => ds;

async function add(deps: Deps, o: Partial<NewDecision>) {
  const { id: _i, createdAt: _c, ...base } = makeDecision();
  return deps.decisions.insert({ ...base, ...o });
}

async function conflictOn(deps: Deps, decisionId: string, targetId = 'ACME-7') {
  return deps.conflicts.insert({
    decisionId,
    targetType: 'jira_issue',
    targetId,
    targetUrl: `https://x/browse/${targetId}`,
    explanation: 'Adds GraphQL',
    targetExcerpt: 'Add GraphQL endpoint',
    status: 'open',
    resolvedBy: null,
  });
}

describe('getPanelData', () => {
  it('returns open conflicts with their decision and candidates found in the issue and its comments', async () => {
    const deps = createMemoryDeps();
    const decision = await add(deps, { status: 'active', sourceId: 'p1' });
    await conflictOn(deps, decision.id);
    await add(deps, { status: 'candidate', sourceId: 'ACME-7', title: 'From issue' });
    await add(deps, { status: 'candidate', sourceId: 'ACME-7#9', title: 'From comment' });
    await add(deps, { status: 'candidate', sourceId: 'ACME-70', title: 'Other issue' });

    const data = await getPanelData('jira_issue', 'ACME-7', 'user-1', deps, allowAll);
    expect(data.conflicts).toHaveLength(1);
    expect(data.conflicts[0].decision.id).toBe(decision.id);
    expect(data.conflicts[0].people).toEqual([]);
    expect(data.candidates.map((c) => c.title).sort()).toEqual(['From comment', 'From issue']);
  });

  it("hides a conflict whose decision source the caller can't view", async () => {
    const deps = createMemoryDeps();
    const decision = await add(deps, { status: 'active', sourceId: 'secret-page' });
    await conflictOn(deps, decision.id);
    const denySecret: VisibilityFilter = async (_a, ds) => ds.filter((d) => d.sourceId !== 'secret-page');
    const data = await getPanelData('jira_issue', 'ACME-7', 'user-1', deps, denySecret);
    expect(data.conflicts).toEqual([]);
  });

  it('adds people to loop in from the graph port', async () => {
    const deps = createMemoryDeps({
      graph: {
        async publishDecision() {},
        async peopleToLoopIn() {
          return [{ accountId: 'u9', displayName: 'Anna' }];
        },
      },
    });
    const decision = await add(deps, { status: 'active' });
    await conflictOn(deps, decision.id);
    const data = await getPanelData('jira_issue', 'ACME-7', 'user-1', deps, allowAll);
    expect(data.conflicts[0].people).toEqual([{ accountId: 'u9', displayName: 'Anna' }]);
  });
});

describe('getPanelData for a Confluence page', () => {
  it('returns only conflicts targeting that page, not a Jira issue with the same id', async () => {
    const deps = createMemoryDeps();
    const decision = await add(deps, { status: 'active', sourceId: 'ACME-1' });
    await deps.conflicts.insert({
      decisionId: decision.id, targetType: 'confluence_page', targetId: '42', targetUrl: 'https://x/wiki/42',
      explanation: 'Page contradicts', targetExcerpt: 'x', status: 'open', resolvedBy: null,
    });
    await conflictOn(deps, decision.id, '42');
    const data = await getPanelData('confluence_page', '42', 'user-1', deps, allowAll);
    expect(data.conflicts.map((c) => c.targetType)).toEqual(['confluence_page']);
  });

  it('lists active decisions recorded in the page', async () => {
    const deps = createMemoryDeps();
    await add(deps, { status: 'active', sourceId: '42', title: 'Use Postgres' });
    await add(deps, { status: 'active', sourceId: '43', title: 'Elsewhere' });
    await add(deps, { status: 'rejected', sourceId: '42', title: 'Rejected' });
    const data = await getPanelData('confluence_page', '42', 'user-1', deps, allowAll);
    expect(data.recorded.map((d) => d.title)).toEqual(['Use Postgres']);
  });

  it('names the decision a superseding candidate would replace', async () => {
    const deps = createMemoryDeps();
    const old = await add(deps, { status: 'active', sourceId: '40', title: 'No Safari' });
    await add(deps, { status: 'candidate', sourceId: '42', title: 'Support Safari 17', supersedes: old.id });
    await add(deps, { status: 'candidate', sourceId: '42', title: 'Plain candidate', supersedes: null });
    const data = await getPanelData('confluence_page', '42', 'user-1', deps, allowAll);
    const byTitle = Object.fromEntries(data.candidates.map((c) => [c.title, c.replacesTitle]));
    expect(byTitle).toEqual({ 'Support Safari 17': 'No Safari', 'Plain candidate': null });
  });

  it("hides the replaced decision's title when its source is not visible to the caller", async () => {
    const deps = createMemoryDeps();
    const old = await add(deps, { status: 'active', sourceId: 'secret', title: 'Secret decision' });
    await add(deps, { status: 'candidate', sourceId: '42', title: 'New', supersedes: old.id });
    const denySecret: VisibilityFilter = async (_a, ds) => ds.filter((d) => d.sourceId !== 'secret');
    const data = await getPanelData('confluence_page', '42', 'user-1', deps, denySecret);
    expect(data.candidates[0].replacesTitle).toBeNull();
  });
});

describe('listDecisionsPage', () => {
  it('pages visible decisions and reports the filtered total', async () => {
    const deps = createMemoryDeps();
    for (let i = 0; i < 5; i++) await add(deps, { status: 'active', title: `GraphQL ${i}` });
    await add(deps, { status: 'candidate', title: 'GraphQL candidate' });
    const page = await listDecisionsPage({ status: ['active'], q: 'graphql', limit: 2, offset: 2 }, 'user-1', deps, allowAll);
    expect(page.items).toHaveLength(2);
    expect(page.total).toBe(5);
  });
});

describe('getDecisionDetail', () => {
  it('returns the supersede history oldest to newest and open conflicts', async () => {
    const deps = createMemoryDeps();
    const v1 = await add(deps, { status: 'superseded', title: 'v1' });
    const v2 = await add(deps, { status: 'superseded', title: 'v2', supersedes: v1.id });
    const v3 = await add(deps, { status: 'active', title: 'v3', supersedes: v2.id });
    await deps.decisions.update(v1.id, { supersededBy: v2.id });
    await deps.decisions.update(v2.id, { supersededBy: v3.id });
    await conflictOn(deps, v3.id);

    const detail = await getDecisionDetail(v2.id, 'user-1', deps, allowAll);
    expect(detail?.decision.title).toBe('v2');
    expect(detail?.history.map((d) => d.title)).toEqual(['v1', 'v2', 'v3']);
    expect(detail?.openConflicts).toHaveLength(0);
    expect((await getDecisionDetail(v3.id, 'user-1', deps, allowAll))?.openConflicts).toHaveLength(1);
  });

  it('returns null when the caller cannot view the decision', async () => {
    const deps = createMemoryDeps();
    const d = await add(deps, { status: 'active' });
    expect(await getDecisionDetail(d.id, 'user-1', deps, async () => [])).toBeNull();
  });
});
