import { describe, expect, it } from 'vitest';
import { buildExtractionPrompt, parseExtraction } from '../../src/core/extract';
import type { SourceDoc } from '../../src/core/types';

const SOURCE =
  'Sync notes. After a long debate we decided: we will not adopt GraphQL for the public API, ' +
  'because caching and rate limiting are simpler with REST. Maybe we try gRPC later.';

const item = (overrides: Record<string, unknown> = {}) => ({
  title: 'No GraphQL for public API',
  statement: 'The public API will stay REST; GraphQL will not be adopted.',
  rationale: 'Caching and rate limiting are simpler with REST.',
  excerpt: 'we will not adopt GraphQL for the public API',
  tags: ['api', 'graphql'],
  confidence: 0.9,
  ...overrides,
});

describe('parseExtraction', () => {
  it('parses valid JSON', () => {
    const result = parseExtraction(JSON.stringify({ decisions: [item()] }), SOURCE);
    expect(result).toHaveLength(1);
    expect(result[0].title).toBe('No GraphQL for public API');
    expect(result[0].tags).toEqual(['api', 'graphql']);
  });

  it('parses JSON wrapped in a ```json fence', () => {
    const raw = '```json\n' + JSON.stringify({ decisions: [item()] }) + '\n```';
    expect(parseExtraction(raw, SOURCE)).toHaveLength(1);
  });

  it('returns [] for non-JSON output', () => {
    expect(parseExtraction("sorry, I can't help with that", SOURCE)).toEqual([]);
  });

  it('drops an item whose excerpt is not in the source', () => {
    const raw = JSON.stringify({ decisions: [item({ excerpt: 'GraphQL is banned forever' })] });
    expect(parseExtraction(raw, SOURCE)).toEqual([]);
  });

  it('drops an item below the confidence threshold', () => {
    const raw = JSON.stringify({ decisions: [item({ confidence: 0.5 })] });
    expect(parseExtraction(raw, SOURCE)).toEqual([]);
  });

  it('drops an item missing statement but keeps valid siblings', () => {
    const broken: Record<string, unknown> = item();
    delete broken.statement;
    const raw = JSON.stringify({ decisions: [broken, item({ title: 'Second' })] });
    const result = parseExtraction(raw, SOURCE);
    expect(result.map((d) => d.title)).toEqual(['Second']);
  });

  it('accepts a null rationale', () => {
    const raw = JSON.stringify({ decisions: [item({ rationale: null })] });
    expect(parseExtraction(raw, SOURCE)[0].rationale).toBeNull();
  });
});

describe('buildExtractionPrompt', () => {
  it('includes title, truncated text and the output contract', () => {
    const doc: SourceDoc = {
      type: 'jira_issue',
      id: 'ACME-1',
      url: 'https://example.atlassian.net/browse/ACME-1',
      title: 'API sync notes',
      text: SOURCE + ' ' + 'x'.repeat(50_000),
      updatedAt: '2026-12-03T00:00:00Z',
    };
    const { system, user } = buildExtractionPrompt(doc);
    expect(user).toContain('API sync notes');
    expect(user).toContain('we will not adopt GraphQL');
    expect(user.length).toBeLessThan(13_000);
    expect(system).toContain('verbatim');
    expect(system).toContain('JSON');
  });

  it('tells the model that a Jira issue describes work, so only an explicitly stated decision counts', () => {
    const base = { url: 'https://x', title: 'Add a GraphQL endpoint', text: 'so we add a GraphQL endpoint', updatedAt: '2026-12-03T00:00:00Z' };
    const issue = buildExtractionPrompt({ ...base, type: 'jira_issue', id: 'KAN-7' });
    const comment = buildExtractionPrompt({ ...base, type: 'jira_comment', id: 'KAN-7#1' });
    const page = buildExtractionPrompt({ ...base, type: 'confluence_page', id: '1' });
    expect(issue.user).toContain('describes work to be done');
    expect(comment.user).not.toContain('describes work to be done');
    expect(page.user).not.toContain('describes work to be done');
  });
});
