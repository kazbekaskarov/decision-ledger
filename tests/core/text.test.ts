import { describe, expect, it } from 'vitest';
import { excerptInSource, normalize, tokenize, truncate } from '../../src/core/text';
import { contentHash } from '../../src/core/hash';

describe('excerptInSource', () => {
  it('matches ignoring case and repeated whitespace', () => {
    expect(excerptInSource('We will  NOT use GraphQL', 'Team agreed: we will not use graphql for v2')).toBe(true);
  });
  it('rejects a paraphrase', () => {
    expect(excerptInSource('GraphQL is not going to be used', 'Team agreed: we will not use graphql for v2')).toBe(false);
  });
  it('rejects an empty excerpt', () => {
    expect(excerptInSource('   ', 'anything')).toBe(false);
  });
});

describe('truncate', () => {
  it('keeps length within max', () => {
    expect(truncate('x'.repeat(50_000), 12_000).length).toBeLessThanOrEqual(12_000);
  });
  it('leaves short text unchanged', () => {
    expect(truncate('short', 100)).toBe('short');
  });
});

describe('normalize', () => {
  it('collapses whitespace and trims', () => {
    expect(normalize('  a \n\t b  ')).toBe('a b');
  });
});

describe('tokenize', () => {
  it('lowercases, drops short words and stopwords', () => {
    expect(tokenize('The GraphQL API and the API')).toEqual(new Set(['graphql', 'api']));
  });
});

describe('contentHash', () => {
  it('is stable and content-sensitive', () => {
    expect(contentHash('a')).toBe(contentHash('a'));
    expect(contentHash('a')).not.toBe(contentHash('b'));
    expect(contentHash('a')).toMatch(/^[0-9a-f]{64}$/);
  });
});
