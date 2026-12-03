import { describe, expect, it } from 'vitest';
import { createTwgPort, parsePeople, type TwgRequest } from '../../src/atlassian/twg';
import type { Conflict } from '../../src/core/types';
import { makeDecision } from '../helpers';

const conflict: Conflict = {
  id: 'c1',
  decisionId: 'd1',
  targetType: 'jira_issue',
  targetId: 'CX-14',
  targetUrl: 'https://x/browse/CX-14',
  explanation: 'x',
  targetExcerpt: 'y',
  status: 'open',
  createdAt: '2026-12-03T00:00:00Z',
  resolvedBy: null,
};

const user = (accountId: string, name: string) => ({ accountId, name });
const pageResponse = (field: string, users: Array<{ accountId: string; name: string }>) => ({
  data: { [field]: { edges: users.map((u) => ({ node: u })) } },
});
const commentsResponse = (users: Array<{ accountId: string; name: string }>) => ({
  data: { jiraWorkItemComments: { edges: users.map((u) => ({ node: { author: u } })) } },
});

function fakeRequest(): TwgRequest & { calls: Array<{ query: string; id: string }> } {
  const calls: Array<{ query: string; id: string }> = [];
  const request = (async (query: string, variables: Record<string, unknown>) => {
    calls.push({ query, id: String(variables.id) });
    if (query.includes('confluencePageContributors')) return pageResponse('confluencePageContributors', [user('u1', 'Anna'), user('app', 'Decision Ledger')]);
    if (query.includes('confluencePageOwners')) return pageResponse('confluencePageOwners', [user('u1', 'Anna'), user('u2', 'Ben')]);
    if (query.includes('jiraWorkItemComments')) return commentsResponse([user('u3', 'Chen'), user('u2', 'Ben')]);
    return {};
  }) as TwgRequest & { calls: Array<{ query: string; id: string }> };
  request.calls = calls;
  return request;
}

describe('parsePeople', () => {
  it('reads users from connection nodes and from comment authors, skipping nodes without an account', () => {
    expect(parsePeople(pageResponse('confluencePageOwners', [user('u1', 'Anna')]), 'confluencePageOwners')).toEqual([
      { accountId: 'u1', displayName: 'Anna' },
    ]);
    expect(parsePeople(commentsResponse([user('u3', 'Chen')]), 'jiraWorkItemComments')).toEqual([{ accountId: 'u3', displayName: 'Chen' }]);
    expect(parsePeople({ data: { confluencePageOwners: { edges: [{ node: {} }] } } }, 'confluencePageOwners')).toEqual([]);
    expect(parsePeople({ errors: [{ message: 'nope' }] }, 'confluencePageOwners')).toEqual([]);
  });
});

describe('createTwgPort.peopleToLoopIn', () => {
  it("asks the graph about the decision's page and the conflicting issue, by ARI, and merges people without the app", async () => {
    const request = fakeRequest();
    const port = createTwgPort({ request, cloudId: 'cloud-1', appAccountId: 'app', issueIdOf: async (key) => (key === 'CX-14' ? '10014' : null) });
    const decision = makeDecision({ sourceType: 'confluence_decision_item', sourceId: '4128769#abc' });

    const people = await port.peopleToLoopIn(conflict, decision);

    expect(people).toEqual([
      { accountId: 'u1', displayName: 'Anna' },
      { accountId: 'u2', displayName: 'Ben' },
      { accountId: 'u3', displayName: 'Chen' },
    ]);
    expect(request.calls.map((c) => c.id)).toContain('ari:cloud:confluence:cloud-1:page/4128769');
    expect(request.calls.map((c) => c.id)).toContain('ari:cloud:jira:cloud-1:issue/10014');
  });

  it('uses comment authors when the decision comes from a Jira issue, and keeps going when one lookup fails', async () => {
    const calls: string[] = [];
    const request: TwgRequest = async (query, variables) => {
      calls.push(String(variables.id));
      if (String(variables.id).endsWith('/10011')) throw new Error('graph down');
      return commentsResponse([user('u3', 'Chen')]);
    };
    const port = createTwgPort({ request, cloudId: 'c', appAccountId: 'app', issueIdOf: async (key) => ({ 'CX-11': '10011', 'CX-14': '10014' })[key] ?? null });
    const people = await port.peopleToLoopIn(conflict, makeDecision({ sourceType: 'jira_comment', sourceId: 'CX-11#84901' }));
    expect(calls).toEqual(['ari:cloud:jira:c:issue/10011', 'ari:cloud:jira:c:issue/10014']);
    expect(people).toEqual([{ accountId: 'u3', displayName: 'Chen' }]);
  });

  it('returns at most 5 people', async () => {
    const many = Array.from({ length: 9 }, (_, i) => user(`u${i}`, `P${i}`));
    const request: TwgRequest = async () => commentsResponse(many);
    const port = createTwgPort({ request, cloudId: 'c', appAccountId: 'app', issueIdOf: async () => '1' });
    expect(await port.peopleToLoopIn(conflict, makeDecision({ sourceType: 'jira_issue', sourceId: 'CX-1' }))).toHaveLength(5);
  });
});

describe('createTwgPort.publishDecision', () => {
  it('is a no-op: writing to Teamwork Graph needs an admin-created connector connection', async () => {
    const request = fakeRequest();
    const port = createTwgPort({ request, cloudId: 'c', appAccountId: 'app', issueIdOf: async () => null });
    await port.publishDecision(makeDecision());
    expect(request.calls).toEqual([]);
  });
});
