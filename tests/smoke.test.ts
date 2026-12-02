import { describe, expect, it } from 'vitest';
import { DEFAULT_DAILY_LLM_QUOTA, MAX_SCAN_DOCS } from '../src/config';

describe('config', () => {
  it('pins the cost-control values from the spec', () => {
    expect(DEFAULT_DAILY_LLM_QUOTA).toBe(200);
    expect(MAX_SCAN_DOCS).toBe(50);
  });
});
