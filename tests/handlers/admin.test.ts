import { describe, expect, it } from 'vitest';
import { ADMIN_MODULE_KEY, parseSettingsPatch, requireAdminModule } from '../../src/handlers/admin';

describe('parseSettingsPatch', () => {
  it('accepts valid toggles, quota and map', () => {
    expect(
      parseSettingsPatch({ autoScanEnabled: false, autoComment: true, dailyLlmQuota: 50, spaceProjectMap: { ENG: 'PAY' } }),
    ).toEqual({ autoScanEnabled: false, autoComment: true, dailyLlmQuota: 50, spaceProjectMap: { ENG: 'PAY' } });
  });

  it('returns an empty patch for an empty payload', () => {
    expect(parseSettingsPatch({})).toEqual({});
  });

  it.each([-1, 5001, 1.5, 'abc'])('rejects dailyLlmQuota %s', (q) => {
    expect(() => parseSettingsPatch({ dailyLlmQuota: q })).toThrow(/dailyLlmQuota/);
  });

  it('accepts the quota bounds 0 and 5000', () => {
    expect(parseSettingsPatch({ dailyLlmQuota: 0 }).dailyLlmQuota).toBe(0);
    expect(parseSettingsPatch({ dailyLlmQuota: '5000' }).dailyLlmQuota).toBe(5000);
  });

  it.each(['autoScanEnabled', 'autoComment'])('rejects a non-boolean %s', (key) => {
    expect(() => parseSettingsPatch({ [key]: 'true' })).toThrow(new RegExp(key));
  });

  it('rejects a space→project map with invalid keys or values', () => {
    expect(() => parseSettingsPatch({ spaceProjectMap: { ENG: 'not a key' } })).toThrow(/spaceProjectMap/);
    expect(() => parseSettingsPatch({ spaceProjectMap: { '': 'PAY' } })).toThrow(/spaceProjectMap/);
    expect(() => parseSettingsPatch({ spaceProjectMap: ['PAY'] })).toThrow(/spaceProjectMap/);
  });

  it('upper-cases project keys in the map', () => {
    expect(parseSettingsPatch({ spaceProjectMap: { eng: 'pay' } }).spaceProjectMap).toEqual({ eng: 'PAY' });
  });
});

describe('requireAdminModule', () => {
  it('passes when called from the admin page', () => {
    expect(() => requireAdminModule({ moduleKey: ADMIN_MODULE_KEY })).not.toThrow();
  });

  it('rejects calls from any other module', () => {
    expect(() => requireAdminModule({ moduleKey: 'decision-ledger-issue-panel' })).toThrow(/admin/i);
    expect(() => requireAdminModule({})).toThrow(/admin/i);
  });
});
