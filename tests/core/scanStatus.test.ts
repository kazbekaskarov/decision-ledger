import { describe, expect, it } from 'vitest';
import { withScanStatus } from '../../src/core/scanStatus';
import { createMemoryDeps } from '../../src/storage/memory';

const summary = { processed: 3, unchanged: 1, deferred: 0, created: 4 };
const at = new Date('2026-12-03T10:00:00Z');

describe('withScanStatus', () => {
  it('records running, then done with the summary, keeping other settings', async () => {
    const deps = createMemoryDeps({ now: () => at });
    await deps.settings.set({ ...(await deps.settings.get()), dailyLlmQuota: 42 });
    let seenWhileRunning: unknown;

    await withScanStatus(deps, 'project PAY', async () => {
      seenWhileRunning = (await deps.settings.get()).lastScan?.state;
      return summary;
    });

    const settings = await deps.settings.get();
    expect(seenWhileRunning).toBe('running');
    expect(settings.dailyLlmQuota).toBe(42);
    expect(settings.lastScan).toEqual({ state: 'done', target: 'project PAY', at: at.toISOString(), summary, error: null });
  });

  it('records failed with the error message and rethrows', async () => {
    const deps = createMemoryDeps({ now: () => at });
    await expect(
      withScanStatus(deps, 'space ENG', async () => {
        throw new Error('Confluence 403');
      }),
    ).rejects.toThrow('Confluence 403');
    expect((await deps.settings.get()).lastScan).toMatchObject({ state: 'failed', target: 'space ENG', error: 'Confluence 403', summary: null });
  });
});
