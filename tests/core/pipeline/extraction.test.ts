import { describe, expect, it } from 'vitest';
import fixture from '../../fixtures/adf/decisions-page.json';
import { processSource, scanSources } from '../../../src/core/pipeline/extraction';
import { createMemoryDeps } from '../../../src/storage/memory';
import { adfToText } from '../../../src/core/adf';
import { MAX_SOURCE_CHARS } from '../../../src/config';
import { FakeLlm, extractionResponse, makeDoc } from '../../fakes';

const POSTGRES = {
  title: 'Postgres over MongoDB',
  statement: 'Use Postgres instead of MongoDB for reporting.',
  excerpt: 'we will use Postgres, not MongoDB',
};

describe('processSource', () => {
  it('stores LLM-found decisions as candidates with source link and excerpt', async () => {
    const llm = new FakeLlm(() => extractionResponse([POSTGRES]));
    const deps = createMemoryDeps({ llm });
    const result = await processSource(makeDoc(), deps);
    expect(result).toEqual({ status: 'processed', created: 1 });
    const [saved] = await deps.decisions.list({});
    expect(saved.status).toBe('candidate');
    expect(saved.sourceUrl).toBe('https://example.atlassian.net/browse/ACME-1');
    expect(saved.sourceExcerpt).toBe('we will use Postgres, not MongoDB');
    expect(saved.scopeProjectKey).toBe('ACME');
    expect(saved.decidedBy).toBe('user-1');
    expect(llm.calls[0].model).toBe('small');
  });

  it('stores native Confluence decision items as active and still runs the LLM', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    const doc = makeDoc({ type: 'confluence_page', id: '131218', adf: fixture, text: adfToText(fixture), spaceKey: 'ARCH', projectKey: undefined });
    const result = await processSource(doc, deps);
    expect(result.created).toBe(1);
    const [saved] = await deps.decisions.list({});
    expect(saved.status).toBe('active');
    expect(saved.sourceType).toBe('confluence_decision_item');
    expect(saved.statement).toBe('We will not adopt GraphQL for the public API.');
    expect(saved.scopeSpaceKey).toBe('ARCH');
    expect(llm.calls).toHaveLength(1);
  });

  it('skips unchanged content without calling the LLM again', async () => {
    const llm = new FakeLlm(() => extractionResponse([POSTGRES]));
    const deps = createMemoryDeps({ llm });
    await processSource(makeDoc(), deps);
    const second = await processSource(makeDoc(), deps);
    expect(second).toEqual({ status: 'unchanged', created: 0 });
    expect(llm.calls).toHaveLength(1);
  });

  it('processes one document once when two events for it arrive at the same time', async () => {
    const llm = new FakeLlm(() => extractionResponse([POSTGRES]));
    const deps = createMemoryDeps({ llm });
    const results = await Promise.all([processSource(makeDoc(), deps), processSource(makeDoc(), deps)]);
    expect(results.map((r) => r.status).sort()).toEqual(['processed', 'unchanged']);
    expect(llm.calls).toHaveLength(1);
  });

  it('retries a document on the next event when the LLM call failed', async () => {
    let fail = true;
    const llm = new FakeLlm(() => {
      if (fail) throw new Error('LLM unavailable');
      return extractionResponse([POSTGRES]);
    });
    const deps = createMemoryDeps({ llm });
    await expect(processSource(makeDoc(), deps)).rejects.toThrow('LLM unavailable');
    fail = false;
    expect(await processSource(makeDoc(), deps)).toEqual({ status: 'processed', created: 1 });
  });

  it('returns empty for blank text without calling the LLM', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    expect(await processSource(makeDoc({ text: '   ' }), deps)).toEqual({ status: 'empty', created: 0 });
    expect(llm.calls).toHaveLength(0);
  });

  it('caps the source text sent to the LLM for very long documents', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    await processSource(makeDoc({ text: 'word '.repeat(40_000) }), deps);
    const sent = llm.calls[0].user.split('Content:\n')[1];
    expect(sent.length).toBeLessThanOrEqual(MAX_SOURCE_CHARS);
  });

  it('does not insert a duplicate of an existing decision', async () => {
    const llm = new FakeLlm(() => extractionResponse([POSTGRES]));
    const deps = createMemoryDeps({ llm });
    await processSource(makeDoc(), deps);
    await processSource(makeDoc({ id: 'ACME-2', text: makeDoc().text + ' Again.' }), deps);
    expect(await deps.decisions.count({})).toBe(1);
  });

  it('counts each LLM call against the daily quota', async () => {
    const deps = createMemoryDeps({ llm: new FakeLlm(), now: () => new Date('2026-12-03T12:00:00Z') });
    await processSource(makeDoc(), deps);
    expect(await deps.usage.llmCallsOn('2026-12-03')).toBe(1);
  });
});

describe('scanSources', () => {
  it('defers docs once the quota is exhausted and picks them up on a later run', async () => {
    let current = new Date('2026-12-03T12:00:00Z');
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm, now: () => current });
    await deps.settings.set({ dailyLlmQuota: 3 });
    const docs = [1, 2, 3, 4, 5].map((n) => makeDoc({ id: `ACME-${n}`, text: `Issue ${n} text` }));

    const first = await scanSources(docs, deps);
    expect(first).toEqual({ processed: 3, unchanged: 0, deferred: 2, created: 0 });
    expect(await deps.sources.getHash('jira_issue', 'ACME-4')).toBeFalsy(); // not marked processed

    current = new Date('2026-12-04T12:00:00Z');
    const second = await scanSources(docs, deps);
    expect(second).toEqual({ processed: 2, unchanged: 3, deferred: 0, created: 0 });
  });

  it('processes at most MAX_SCAN_DOCS documents per run', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    await deps.settings.set({ dailyLlmQuota: 1000 });
    const docs = Array.from({ length: 60 }, (_, n) => makeDoc({ id: `ACME-${n}`, text: `Issue ${n}` }));
    const result = await scanSources(docs, deps);
    expect(result.processed).toBe(50);
  });
});
