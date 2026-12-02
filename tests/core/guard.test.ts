import { describe, expect, it } from 'vitest';
import { canCallLlm, recordLlmCall } from '../../src/core/guard';
import { createMemoryDeps } from '../../src/storage/memory';

const now = () => new Date('2026-12-03T12:00:00Z');

describe('canCallLlm', () => {
  it('allows calls when enabled and under quota', async () => {
    expect(await canCallLlm(createMemoryDeps({ now }))).toBe(true);
  });

  it('blocks calls when the kill switch is off', async () => {
    const deps = createMemoryDeps({ now });
    await deps.settings.set({ autoScanEnabled: false });
    expect(await canCallLlm(deps)).toBe(false);
  });

  it('blocks calls once the daily quota is reached', async () => {
    const deps = createMemoryDeps({ now });
    await deps.settings.set({ dailyLlmQuota: 2 });
    await recordLlmCall(deps);
    expect(await canCallLlm(deps)).toBe(true);
    await recordLlmCall(deps);
    expect(await canCallLlm(deps)).toBe(false);
  });

  it('resets on a new UTC day', async () => {
    let current = new Date('2026-12-03T23:59:00Z');
    const deps = createMemoryDeps({ now: () => current });
    await deps.settings.set({ dailyLlmQuota: 1 });
    await recordLlmCall(deps);
    expect(await canCallLlm(deps)).toBe(false);
    current = new Date('2026-12-04T00:01:00Z');
    expect(await canCallLlm(deps)).toBe(true);
  });
});
