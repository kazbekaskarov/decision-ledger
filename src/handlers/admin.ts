import type { Settings } from '../core/types';

export const ADMIN_MODULE_KEY = 'decision-ledger-admin-page';

const MAX_DAILY_QUOTA = 5000;
const PROJECT_KEY = /^[A-Z][A-Z0-9_]{1,9}$/;
const MAX_MAP_ENTRIES = 200;

/** Settings and scans change site-wide behaviour, so only the Jira admin page may call them. */
export function requireAdminModule(context: { moduleKey?: string }): void {
  if (context.moduleKey !== ADMIN_MODULE_KEY) throw new Error('This action is only available on the Decision Ledger admin page');
}

function bool(payload: Record<string, unknown>, key: 'autoScanEnabled' | 'autoComment'): boolean | undefined {
  const value = payload[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') throw new Error(`${key} must be true or false`);
  return value;
}

function quota(value: unknown): number | undefined {
  if (value === undefined) return undefined;
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > MAX_DAILY_QUOTA) {
    throw new Error(`dailyLlmQuota must be a whole number from 0 to ${MAX_DAILY_QUOTA}`);
  }
  return n;
}

function spaceMap(value: unknown): Record<string, string> | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('spaceProjectMap must map space keys to project keys');
  }
  const entries = Object.entries(value);
  if (entries.length > MAX_MAP_ENTRIES) throw new Error(`spaceProjectMap allows at most ${MAX_MAP_ENTRIES} entries`);
  const result: Record<string, string> = {};
  for (const [space, project] of entries) {
    const projectKey = typeof project === 'string' ? project.trim().toUpperCase() : '';
    if (!space.trim() || !PROJECT_KEY.test(projectKey)) {
      throw new Error(`spaceProjectMap has an invalid entry: "${space}" → "${String(project)}"`);
    }
    result[space.trim()] = projectKey;
  }
  return result;
}

/** Validates an `updateSettings` payload; throws a user-readable error on the first invalid field. */
export function parseSettingsPatch(payload: Record<string, unknown>): Partial<Settings> {
  const patch: Partial<Settings> = {};
  const autoScanEnabled = bool(payload, 'autoScanEnabled');
  const autoComment = bool(payload, 'autoComment');
  const dailyLlmQuota = quota(payload.dailyLlmQuota);
  const spaceProjectMap = spaceMap(payload.spaceProjectMap);
  if (autoScanEnabled !== undefined) patch.autoScanEnabled = autoScanEnabled;
  if (autoComment !== undefined) patch.autoComment = autoComment;
  if (dailyLlmQuota !== undefined) patch.dailyLlmQuota = dailyLlmQuota;
  if (spaceProjectMap !== undefined) patch.spaceProjectMap = spaceProjectMap;
  return patch;
}
