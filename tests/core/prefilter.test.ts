import { describe, expect, it } from 'vitest';
import { selectRelevant } from '../../src/core/prefilter';
import { makeDecision } from '../helpers';

const graphql = makeDecision({ id: 'g', title: 'No GraphQL', statement: 'We will not adopt GraphQL for the public API.', tags: ['api', 'graphql'] });
const postgres = makeDecision({ id: 'p', title: 'Postgres', statement: 'Use Postgres instead of MongoDB for reporting.', tags: ['storage'] });
const safari = makeDecision({ id: 's', title: 'Safari 15', statement: 'We do not support Safari 15.', tags: ['browser'] });

describe('selectRelevant', () => {
  it('ranks the decision sharing the most terms first', () => {
    const result = selectRelevant('Add GraphQL endpoint for reports API', [postgres, graphql, safari]);
    expect(result[0].id).toBe('g');
  });

  it('excludes decisions with no overlap', () => {
    const result = selectRelevant('Add GraphQL endpoint', [postgres, safari]);
    expect(result).toEqual([]);
  });

  it('never returns non-active decisions', () => {
    const superseded = { ...graphql, id: 'old', status: 'superseded' as const };
    const candidate = { ...graphql, id: 'cand', status: 'candidate' as const };
    expect(selectRelevant('GraphQL API', [superseded, candidate])).toEqual([]);
  });

  it('limits results to topN', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...graphql, id: `g${i}` }));
    expect(selectRelevant('GraphQL API', many, 8)).toHaveLength(8);
  });

  it('boosts decisions in the same project when scores tie', () => {
    const a = { ...graphql, id: 'other', scopeProjectKey: 'OTHER' };
    const b = { ...graphql, id: 'mine', scopeProjectKey: 'ACME' };
    expect(selectRelevant('GraphQL API', [a, b], 8, { projectKey: 'ACME' })[0].id).toBe('mine');
  });

  it('returns [] for an empty pool', () => {
    expect(selectRelevant('GraphQL', [])).toEqual([]);
  });
});
