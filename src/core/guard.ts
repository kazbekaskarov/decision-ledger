import type { Deps } from './ports';

export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** False when the admin kill switch is off or today's LLM quota is used up. */
export async function canCallLlm(deps: Deps): Promise<boolean> {
  const settings = await deps.settings.get();
  if (!settings.autoScanEnabled) return false;
  const used = await deps.usage.llmCallsOn(utcDay(deps.now()));
  return used < settings.dailyLlmQuota;
}

export async function recordLlmCall(deps: Deps): Promise<void> {
  await deps.usage.incrementLlmCalls(utcDay(deps.now()));
}
