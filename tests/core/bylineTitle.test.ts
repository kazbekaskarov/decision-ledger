import { describe, expect, it } from 'vitest';
import { bylineTitle } from '../../src/core/bylineTitle';

describe('bylineTitle', () => {
  it('counts decisions and conflicts', () => {
    expect(bylineTitle({ recorded: 4, candidates: 0, conflicts: 1 })).toBe('1 conflict · 4 decisions');
  });

  it('counts candidates as decisions to review', () => {
    expect(bylineTitle({ recorded: 1, candidates: 2, conflicts: 0 })).toBe('1 decision · 2 to review');
  });

  it('puts conflicts first and drops zero parts', () => {
    expect(bylineTitle({ recorded: 0, candidates: 1, conflicts: 2 })).toBe('2 conflicts · 1 to review');
  });

  it('falls back to the app name when there is nothing', () => {
    expect(bylineTitle({ recorded: 0, candidates: 0, conflicts: 0 })).toBe('Decisions');
  });
});
