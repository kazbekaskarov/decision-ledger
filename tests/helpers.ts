import type { Decision } from '../src/core/types';

export function makeDecision(overrides: Partial<Decision> = {}): Decision {
  return {
    id: 'd1',
    title: 'No GraphQL',
    statement: 'The public API will stay REST; GraphQL will not be adopted.',
    rationale: null,
    status: 'active',
    sourceType: 'confluence_page',
    sourceId: 'p1',
    sourceUrl: 'https://example.atlassian.net/wiki/p1',
    sourceExcerpt: 'we will not adopt GraphQL',
    scopeProjectKey: null,
    scopeSpaceKey: 'ARCH',
    tags: ['api'],
    decidedBy: null,
    decidedAt: null,
    confirmedBy: null,
    confirmedAt: null,
    supersededBy: null,
    supersedes: null,
    confidence: null,
    createdAt: '2026-12-01T00:00:00Z',
    ...overrides,
  };
}
