import { describe, expect, it } from 'vitest';
import { retryConcurrent } from '../../src/storage/migrations';

describe('retryConcurrent', () => {
  it('retries when a concurrent first run made a migration fail, and succeeds once the other run finished', async () => {
    let calls = 0;
    await retryConcurrent(async () => {
      calls++;
      if (calls < 3) throw new Error('Failed to execute migration with name v011_conflicts_open_key');
    }, 4, 0);
    expect(calls).toBe(3);
  });

  it('gives up after the last attempt and reports the error', async () => {
    let calls = 0;
    await expect(
      retryConcurrent(async () => {
        calls++;
        throw new Error('still failing');
      }, 3, 0),
    ).rejects.toThrow('still failing');
    expect(calls).toBe(3);
  });
});
