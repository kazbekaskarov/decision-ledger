import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/atlassian/jira', () => ({ fetchIssueDocs: vi.fn(), postComment: vi.fn() }));
vi.mock('../../src/atlassian/confluence', () => ({ fetchPageDoc: vi.fn(), listSpacePageIds: vi.fn() }));
vi.mock('../../src/handlers/runtime', () => ({ buildDeps: vi.fn() }));

import { checkPages, watchLinkedSpaces, type PageSource } from '../../src/handlers/watch';
import { createMemoryDeps } from '../../src/storage/memory';
import type { SourceDoc } from '../../src/core/types';
import { FakeLlm, makeDoc } from '../fakes';
import { makeDecision } from '../helpers';

const page = (id: string, text: string): SourceDoc =>
  makeDoc({ type: 'confluence_page', id, text, spaceKey: 'PAY', projectKey: undefined, url: `https://x/wiki/pages/${id}` });

function source(pages: SourceDoc[]): PageSource & { listed: string[] } {
  const listed: string[] = [];
  return {
    listed,
    async listPageIds(spaceKey) {
      listed.push(spaceKey);
      return pages.filter((p) => p.spaceKey === spaceKey).map((p) => p.id);
    },
    async fetchPage(id) {
      return pages.find((p) => p.id === id)!;
    },
  };
}

async function seedActive(deps: ReturnType<typeof createMemoryDeps>) {
  const { id: _i, createdAt: _c, ...d } = makeDecision({ statement: 'We will not support Safari for the dashboard.', tags: ['safari'], scopeSpaceKey: 'PAY' });
  await deps.decisions.insert(d);
}

describe('watchLinkedSpaces', () => {
  it('extracts from and checks the pages of every space linked to a project, once per page version', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    await deps.settings.set({ spaceProjectMap: { PAY: 'KAN' } });
    await seedActive(deps);
    const pages = source([page('11', 'From v1.3 we will support Safari 17 on the dashboard.')]);

    await watchLinkedSpaces(pages, deps);
    expect(pages.listed).toEqual(['PAY']);
    expect(llm.calls.map((c) => c.model)).toEqual(['small', 'large']);

    await watchLinkedSpaces(pages, deps);
    expect(llm.calls).toHaveLength(2);
  });

  it('does nothing when automatic scanning is turned off', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    await deps.settings.set({ spaceProjectMap: { PAY: 'KAN' }, autoScanEnabled: false });
    const pages = source([page('11', 'text')]);
    await watchLinkedSpaces(pages, deps);
    expect(pages.listed).toEqual([]);
  });
});

describe('checkPages', () => {
  it('checks given pages in order, so a later page can reverse a decision an earlier one recorded', async () => {
    const llm = new FakeLlm();
    const deps = createMemoryDeps({ llm });
    await seedActive(deps);
    const pages = source([page('11', 'Safari 17 support from v1.3.'), page('12', 'Another Safari note.')]);
    await checkPages(['11', '12'], pages, deps);
    expect(llm.calls.filter((c) => c.model === 'large')).toHaveLength(2);
  });
});
