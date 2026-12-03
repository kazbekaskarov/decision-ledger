import { describe, expect, it } from 'vitest';
import { buildDecisionWhere, decisionToRow, rowToDecision } from '../../src/storage/sqlMapping';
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
