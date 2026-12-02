import { describe, expect, it } from 'vitest';
import { buildConflictPrompt, parseConflictVerdicts } from '../../src/core/conflict';
import { makeDecision } from '../helpers';
import { makeDoc } from '../fakes';

const SOURCE = 'Add GraphQL endpoint for reports so the dashboard can query nested data.';

const verdict = (overrides: Record<string, unknown> = {}) => ({
  decisionId: 'g',
  kind: 'conflict',
  confidence: 0.92,
  explanation: 'The issue adds a GraphQL endpoint, but the team decided not to adopt GraphQL.',
  targetExcerpt: 'Add GraphQL endpoint for reports',
  ...overrides,
});

describe('parseConflictVerdicts', () => {
  it('parses valid verdicts', () => {
    const raw = JSON.stringify({ verdicts: [verdict()] });
    const result = parseConflictVerdicts(raw, SOURCE, ['g']);
    expect(result).toHaveLength(1);
    expect(result[0].kind).toBe('conflict');
  });

  it('drops verdicts for unknown decision ids', () => {
    const raw = JSON.stringify({ verdicts: [verdict({ decisionId: 'invented' })] });
    expect(parseConflictVerdicts(raw, SOURCE, ['g'])).toEqual([]);
  });

  it('drops low-confidence verdicts', () => {
    const raw = JSON.stringify({ verdicts: [verdict({ confidence: 0.6 })] });
    expect(parseConflictVerdicts(raw, SOURCE, ['g'])).toEqual([]);
  });

  it('drops verdicts whose excerpt is not in the source', () => {
    const raw = JSON.stringify({ verdicts: [verdict({ targetExcerpt: 'Switch everything to GraphQL now' })] });
    expect(parseConflictVerdicts(raw, SOURCE, ['g'])).toEqual([]);
  });

  it('returns [] for garbage', () => {
    expect(parseConflictVerdicts('not json at all', SOURCE, ['g'])).toEqual([]);
  });

  it('keeps reversal verdicts and drops none verdicts', () => {
    const raw = JSON.stringify({ verdicts: [verdict({ kind: 'reversal' }), verdict({ kind: 'none' })] });
    expect(parseConflictVerdicts(raw, SOURCE, ['g']).map((v) => v.kind)).toEqual(['reversal']);
  });
});

describe('buildConflictPrompt', () => {
  it('lists each decision with its id and includes the document text', () => {
    const decision = makeDecision({ id: 'g', statement: 'We will not adopt GraphQL for the public API.' });
    const { system, user } = buildConflictPrompt(makeDoc({ title: 'Reports API', text: SOURCE }), [decision]);
    expect(user).toContain('[g]');
    expect(user).toContain('We will not adopt GraphQL');
    expect(user).toContain(SOURCE);
    expect(system).toContain('reversal');
    expect(system).toContain('verbatim');
  });
});
