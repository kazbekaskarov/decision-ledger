import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/atlassian/jira', () => ({ fetchIssueDocs: vi.fn(), postComment: vi.fn() }));
vi.mock('../../src/atlassian/confluence', () => ({ fetchPageDoc: vi.fn() }));
vi.mock('../../src/handlers/runtime', () => ({ buildDeps: vi.fn() }));

import { handleDocs } from '../../src/handlers/triggers';
import { createMemoryDeps } from '../../src/storage/memory';
import { FakeLlm, makeDoc } from '../fakes';

describe('handleDocs', () => {
  it('skips documents written by the app itself', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm, appAccountId: 'app-acc' });
    await handleDocs([makeDoc({ authorAccountId: 'app-acc' })], new Set(['ACME-1']), deps);
    expect(llm.calls).toHaveLength(0);
  });

  it('extracts from every changed doc but checks only the requested ones', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    const { id: _i, createdAt: _c, ...active } = (await import('../helpers')).makeDecision({
      statement: 'We will use Postgres for reporting storage.',
      tags: ['postgres'],
    });
    await deps.decisions.insert(active);
    const issue = makeDoc({ id: 'ACME-1', text: 'Postgres reporting storage migration' });
    const comment = makeDoc({ id: 'ACME-1#5', type: 'jira_comment', text: 'Postgres reporting storage note' });
    await handleDocs([issue, comment], new Set(['ACME-1']), deps);
    const models = llm.calls.map((c) => c.model);
    expect(models.filter((m) => m === 'small')).toHaveLength(2);
    expect(models.filter((m) => m === 'large')).toHaveLength(1);
  });

  it('still checks a document for conflicts when a scan already extracted it', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    const { id: _i, createdAt: _c, ...active } = (await import('../helpers')).makeDecision({
      statement: 'We will use Postgres for reporting storage.',
      tags: ['postgres'],
    });
    await deps.decisions.insert(active);
    const issue = makeDoc({ id: 'ACME-1', text: 'Postgres reporting storage migration' });
    const { processSource } = await import('../../src/core/pipeline/extraction');
    await processSource(issue, deps); // the scan got there first

    await handleDocs([issue], new Set(['ACME-1']), deps);
    await handleDocs([issue], new Set(['ACME-1']), deps); // a duplicate event for the same content
    expect(llm.calls.filter((c) => c.model === 'large')).toHaveLength(1);
  });
});
