import { describe, expect, it } from 'vitest';
import { buildDecisionWhere, conflictToRow, decisionToRow, rowToConflict, rowToDecision } from '../../src/storage/sqlMapping';
import { makeDecision } from '../helpers';

describe('decision row mapping', () => {
  it('round-trips a decision through a row', () => {
    const d = makeDecision({ tags: ['api', 'graphql'], confidence: 0.9, rationale: 'Caching' });
    expect(rowToDecision(decisionToRow(d))).toEqual(d);
  });

  it('serialises tags as JSON text and tolerates bad JSON on read', () => {
    const row = decisionToRow(makeDecision({ tags: ['a'] }));
    expect(row.tags).toBe('["a"]');
    expect(rowToDecision({ ...row, tags: 'not json' }).tags).toEqual([]);
  });

  it('reads numeric confidence returned as a string', () => {
    const row = { ...decisionToRow(makeDecision()), confidence: '0.75' as unknown as number };
    expect(rowToDecision(row).confidence).toBe(0.75);
  });
});

describe('buildDecisionWhere', () => {
  it('returns no clause for an empty filter', () => {
    expect(buildDecisionWhere({})).toEqual({ clause: '', params: [] });
  });

  it('binds every value as a parameter', () => {
    const { clause, params } = buildDecisionWhere({ status: ['active', 'candidate'], q: "o'brien%", projectKey: 'ACME' });
    expect(clause).toBe(
      'WHERE status IN (?, ?) AND scope_project_key = ? AND (LOWER(title) LIKE ? OR LOWER(statement) LIKE ? OR LOWER(tags) LIKE ?)',
    );
    expect(params).toEqual(['active', 'candidate', 'ACME', "%o'brien\\%%", "%o'brien\\%%", "%o'brien\\%%"]);
    expect(clause).not.toContain('ACME');
  });

  it('filters by space and source id', () => {
    expect(buildDecisionWhere({ spaceKey: 'ARCH', sourceId: 'p1' })).toEqual({
      clause: 'WHERE scope_space_key = ? AND source_id = ?',
      params: ['ARCH', 'p1'],
    });
  });
});

describe('buildDecisionWhere with linked spaces', () => {
  it('matches the project or any space linked to it', () => {
    const { clause, params } = buildDecisionWhere({ projectKey: 'PAY', linkedSpaceKeys: ['ENG', 'OPS'] });
    expect(clause).toBe('WHERE (scope_project_key = ? OR scope_space_key IN (?, ?))');
    expect(params).toEqual(['PAY', 'ENG', 'OPS']);
  });

  it('falls back to the project alone when no spaces are linked', () => {
    expect(buildDecisionWhere({ projectKey: 'PAY', linkedSpaceKeys: [] }).clause).toBe('WHERE scope_project_key = ?');
  });
});

describe('conflict open key', () => {
  const base = {
    id: 'c1', decisionId: 'd1', targetType: 'jira_issue' as const, targetId: 'PLAT-7', targetUrl: 'https://x',
    explanation: 'x', targetExcerpt: 'y', createdAt: '2026-12-03T00:00:00Z', resolvedBy: null,
  };

  it('identifies an open conflict by decision and target so the database can refuse a twin', () => {
    expect(conflictToRow({ ...base, status: 'open' }).open_key).toBe('d1|jira_issue|PLAT-7');
  });

  it('is empty once the conflict is no longer open, so a later conflict can be opened again', () => {
    expect(conflictToRow({ ...base, status: 'dismissed' }).open_key).toBeNull();
    expect(rowToConflict(conflictToRow({ ...base, status: 'open' }))).toEqual({ ...base, status: 'open' });
  });
});
