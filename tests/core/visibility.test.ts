import { describe, expect, it } from 'vitest';
import { createVisibilityFilter, type SourceAccessChecker } from '../../src/core/visibility';
import { makeDecision } from '../helpers';

function checker(visible: Record<string, boolean | 'throw'>) {
  const calls: string[] = [];
  const impl: SourceAccessChecker = {
    async canView(accountId, _type, sourceId) {
      calls.push(`${accountId}:${sourceId}`);
      const v = visible[sourceId];
      if (v === 'throw') throw new Error('network');
      return v ?? false;
    },
  };
  return { impl, calls };
}

const open = makeDecision({ id: 'a', sourceId: 'p-open' });
const secret = makeDecision({ id: 'b', sourceId: 'p-secret' });

describe('filterVisible', () => {
  it('removes decisions whose source the user cannot view', async () => {
    const { impl } = checker({ 'p-open': true, 'p-secret': false });
    const filter = createVisibilityFilter(impl, () => 0);
    expect((await filter('user-1', [open, secret])).map((d) => d.id)).toEqual(['a']);
  });

  it('caches answers per account and source for 5 minutes', async () => {
    let now = 0;
    const { impl, calls } = checker({ 'p-open': true });
    const filter = createVisibilityFilter(impl, () => now);
    await filter('user-1', [open]);
    now = 299_000;
    await filter('user-1', [open]);
    expect(calls).toHaveLength(1);
    now = 301_000;
    await filter('user-1', [open]);
    expect(calls).toHaveLength(2);
  });

  it('does not share the cache between accounts', async () => {
    const { impl, calls } = checker({ 'p-open': true });
    const filter = createVisibilityFilter(impl, () => 0);
    await filter('user-1', [open]);
    await filter('user-2', [open]);
    expect(calls).toEqual(['user-1:p-open', 'user-2:p-open']);
  });

  it('treats a failing check as not visible', async () => {
    const { impl } = checker({ 'p-open': 'throw' });
    const filter = createVisibilityFilter(impl, () => 0);
    expect(await filter('user-1', [open])).toEqual([]);
  });

  it('checks a shared source only once per call', async () => {
    const { impl, calls } = checker({ 'p-open': true });
    const filter = createVisibilityFilter(impl, () => 0);
    const twin = makeDecision({ id: 'c', sourceId: 'p-open' });
    expect(await filter('user-1', [open, twin])).toHaveLength(2);
    expect(calls).toHaveLength(1);
  });
});
