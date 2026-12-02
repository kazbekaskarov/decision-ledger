import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/adf/decisions-page.json';
import { adfToText, extractNativeDecisions } from '../../src/core/adf';

describe('extractNativeDecisions', () => {
  it('returns only DECIDED decision items', () => {
    const result = extractNativeDecisions(fixture);
    expect(result).toEqual([
      {
        statement: 'We will not adopt GraphQL for the public API.',
        excerpt: 'We will not adopt GraphQL for the public API.',
      },
    ]);
  });
  it('returns [] for malformed input', () => {
    expect(extractNativeDecisions(null)).toEqual([]);
    expect(extractNativeDecisions({})).toEqual([]);
    expect(extractNativeDecisions('nope')).toEqual([]);
  });
});

describe('adfToText', () => {
  it('flattens headings, mentions, decisions and tables', () => {
    const text = adfToText(fixture);
    expect(text).toContain('Architecture decisions');
    expect(text).toContain('@Anna');
    expect(text).toContain('We will not adopt GraphQL for the public API.');
    expect(text).toContain('Postgres');
    expect(text).toContain('chosen');
  });
  it('separates block nodes so words do not run together', () => {
    expect(adfToText(fixture)).not.toContain('decisionsOwner');
  });
  it('returns empty string for malformed input', () => {
    expect(adfToText(null)).toBe('');
    expect(adfToText({})).toBe('');
  });
});
