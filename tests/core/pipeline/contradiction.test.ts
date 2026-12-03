import { describe, expect, it, vi } from 'vitest';
import { checkSource } from '../../../src/core/pipeline/contradiction';
import { createMemoryDeps } from '../../../src/storage/memory';
import type { Deps } from '../../../src/core/ports';
import type { NewDecision } from '../../../src/core/types';
import { FakeLlm, makeDoc } from '../../fakes';
import { makeDecision } from '../../helpers';

const ISSUE_TEXT = 'Add GraphQL endpoint for reports so the dashboard can query nested data.';

async function seedGraphqlDecision(deps: Deps) {
  const { id: _id, createdAt: _c, ...rest } = makeDecision({
    statement: 'We will not adopt GraphQL for the public API.',
    tags: ['api', 'graphql'],
  });
  return deps.decisions.insert(rest as NewDecision);
}

function verdictLlm(kind: 'conflict' | 'reversal', decisionId: () => string) {
  return new FakeLlm(() =>
    JSON.stringify({
      verdicts: [
        {
          decisionId: decisionId(),
          kind,
          confidence: 0.95,
          explanation: 'Adds GraphQL despite the decision.',
          targetExcerpt: 'Add GraphQL endpoint for reports',
        },
      ],
    }),
  );
}

describe('checkSource', () => {
  it('creates one open conflict for a contradicting issue', async () => {
    let decisionId = '';
    const llm = verdictLlm('conflict', () => decisionId);
    const deps = createMemoryDeps({ llm });
    decisionId = (await seedGraphqlDecision(deps)).id;

    const result = await checkSource(makeDoc({ id: 'ACME-7', text: ISSUE_TEXT }), deps);
    expect(result).toEqual({ conflicts: 1, supersedeCandidates: 0 });
    const [conflict] = await deps.conflicts.listForTarget('jira_issue', 'ACME-7', 'open');
    expect(conflict.decisionId).toBe(decisionId);
    expect(conflict.targetExcerpt).toBe('Add GraphQL endpoint for reports');
    expect(llm.calls[0].model).toBe('large');
  });

  it('does not duplicate an open conflict on re-check', async () => {
    let decisionId = '';
    const deps = createMemoryDeps({ llm: verdictLlm('conflict', () => decisionId) });
    decisionId = (await seedGraphqlDecision(deps)).id;
    const doc = makeDoc({ id: 'ACME-7', text: ISSUE_TEXT });
    await checkSource(doc, deps);
    const second = await checkSource(doc, deps);
    expect(second.conflicts).toBe(0);
    expect(await deps.conflicts.listForTarget('jira_issue', 'ACME-7')).toHaveLength(1);
  });

  it('keeps one open conflict when two events check the same issue at once', async () => {
    let decisionId = '';
    const deps = createMemoryDeps({ llm: verdictLlm('conflict', () => decisionId) });
    decisionId = (await seedGraphqlDecision(deps)).id;
    const doc = makeDoc({ id: 'ACME-7', text: ISSUE_TEXT });
    const results = await Promise.all([checkSource(doc, deps), checkSource(doc, deps)]);
    expect(results.map((r) => r.conflicts).sort()).toEqual([0, 1]);
    expect(await deps.conflicts.listForTarget('jira_issue', 'ACME-7', 'open')).toHaveLength(1);
  });

  it('turns a reversal into a superseding candidate instead of a conflict', async () => {
    let decisionId = '';
    const deps = createMemoryDeps({ llm: verdictLlm('reversal', () => decisionId) });
    decisionId = (await seedGraphqlDecision(deps)).id;
    const result = await checkSource(makeDoc({ id: 'ACME-8', text: ISSUE_TEXT }), deps);
    expect(result).toEqual({ conflicts: 0, supersedeCandidates: 1 });
    const [candidate] = await deps.decisions.list({ status: ['candidate'] });
    expect(candidate.supersedes).toBe(decisionId);
    expect(candidate.sourceExcerpt).toBe('Add GraphQL endpoint for reports');
  });

  it('marks an existing candidate from the same source as the replacement instead of adding a duplicate', async () => {
    let decisionId = '';
    const deps = createMemoryDeps({ llm: verdictLlm('reversal', () => decisionId) });
    decisionId = (await seedGraphqlDecision(deps)).id;
    const { id: _i, createdAt: _c, ...base } = makeDecision({
      status: 'candidate',
      sourceId: 'ACME-7',
      title: 'Add GraphQL for reports',
      statement: 'We will add a GraphQL endpoint for reports.',
      sourceExcerpt: 'Add GraphQL endpoint for reports so the dashboard',
      supersedes: null,
    });
    const extracted = await deps.decisions.insert(base as NewDecision);

    const result = await checkSource(makeDoc({ id: 'ACME-7', text: ISSUE_TEXT }), deps);

    expect(result).toEqual({ conflicts: 0, supersedeCandidates: 1 });
    const candidates = await deps.decisions.list({ status: ['candidate'], sourceId: 'ACME-7' });
    expect(candidates).toHaveLength(1);
    expect(candidates[0].id).toBe(extracted.id);
    expect(candidates[0].supersedes).toBe(decisionId);
    expect(candidates[0].statement).toBe('We will add a GraphQL endpoint for reports.');
  });

  it('skips the LLM when no active decision is relevant', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    await seedGraphqlDecision(deps);
    const result = await checkSource(makeDoc({ text: 'Fix typo in onboarding email copy.' }), deps);
    expect(result.skipped).toBe('no-candidates');
    expect(llm.calls).toHaveLength(0);
  });

  it("ignores content authored by the app's own account", async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm, appAccountId: 'app-acc' });
    await seedGraphqlDecision(deps);
    const result = await checkSource(makeDoc({ text: ISSUE_TEXT, authorAccountId: 'app-acc' }), deps);
    expect(result.skipped).toBe('self');
    expect(llm.calls).toHaveLength(0);
  });

  it('skips when the LLM guard blocks calls', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    await deps.settings.set({ autoScanEnabled: false });
    await seedGraphqlDecision(deps);
    expect((await checkSource(makeDoc({ text: ISSUE_TEXT }), deps)).skipped).toBe('quota');
    expect(llm.calls).toHaveLength(0);
  });

  it('posts one comment per new conflict only when autoComment is on', async () => {
    let decisionId = '';
    const deps = createMemoryDeps({ llm: verdictLlm('conflict', () => decisionId) });
    decisionId = (await seedGraphqlDecision(deps)).id;
    const postComment = vi.fn(async (_issueKey: string, _adf: unknown) => {});

    await checkSource(makeDoc({ id: 'ACME-9', text: ISSUE_TEXT }), deps, postComment);
    expect(postComment).not.toHaveBeenCalled();

    await deps.settings.set({ autoComment: true });
    await checkSource(makeDoc({ id: 'ACME-10', text: ISSUE_TEXT }), deps, postComment);
    expect(postComment).toHaveBeenCalledTimes(1);
    expect(postComment.mock.calls[0][0]).toBe('ACME-10');
  });
});
