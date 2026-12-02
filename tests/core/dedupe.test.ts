import { describe, expect, it } from 'vitest';
import { findDuplicate } from '../../src/core/dedupe';
import { makeDecision } from '../helpers';

describe('findDuplicate', () => {
  it('matches a near-identical statement', () => {
    const existing = [makeDecision()];
    const dup = findDuplicate('The public API will stay REST, GraphQL will not be adopted', existing);
    expect(dup?.id).toBe('d1');
  });

  it('returns null for an unrelated statement', () => {
    expect(findDuplicate('We use Postgres instead of MongoDB for reporting.', [makeDecision()])).toBeNull();
  });

  it('ignores rejected decisions', () => {
    const existing = [makeDecision({ status: 'rejected' })];
    expect(findDuplicate('The public API will stay REST; GraphQL will not be adopted.', existing)).toBeNull();
  });
});
