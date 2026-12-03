import type { ScanSummary } from './pipeline/extraction';
import type { Deps } from './ports';
import type { ScanStatus } from './types';

async function save(deps: Deps, status: ScanStatus): Promise<void> {
  await deps.settings.set({ ...(await deps.settings.get()), lastScan: status });
}

/** Runs a bulk scan and records running → done/failed in settings so the admin page can show the outcome. */
export async function withScanStatus(deps: Deps, target: string, run: () => Promise<ScanSummary>): Promise<ScanSummary> {
  const base = { target, at: deps.now().toISOString() };
  await save(deps, { ...base, state: 'running', summary: null, error: null });
  try {
    const summary = await run();
    await save(deps, { ...base, state: 'done', summary, error: null });
    return summary;
  } catch (error) {
    await save(deps, { ...base, state: 'failed', summary: null, error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
}
