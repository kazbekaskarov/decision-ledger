import { fetchPageDoc, listSpacePageIds } from '../atlassian/confluence';
import type { Deps } from '../core/ports';
import type { SourceDoc } from '../core/types';
import { buildDeps } from './runtime';
import { handleDocs } from './triggers';

/** Most recently modified pages read per linked space on each scheduled run. */
export const WATCH_PAGES_PER_SPACE = 10;

/**
 * Only pages saved within this window are read. The schedule runs every five minutes, so each save
 * is seen by two runs; the content hash claim makes the second one a no-op. Unchanged pages are never
 * read, which keeps an idle site at one storage read per run.
 */
export const WATCH_WINDOW_MS = 10 * 60 * 1000;

export interface PageSource {
  listPageIds(spaceKey: string, limit: number, modifiedSince: Date): Promise<string[]>;
  fetchPage(pageId: string): Promise<SourceDoc>;
}

const confluenceSource: PageSource = { listPageIds: listSpacePageIds, fetchPage: fetchPageDoc };

/**
 * Extracts decisions from the given pages and checks each against active decisions, in order.
 * Unchanged pages cost no AI call: extraction and checks each run once per page version.
 */
export async function checkPages(pageIds: string[], source: PageSource, deps: Deps): Promise<void> {
  for (const id of pageIds) {
    const doc = await source.fetchPage(id);
    await handleDocs([doc], new Set([doc.id]), deps);
  }
}

/**
 * The app is installed in Jira only, so Confluence page events never reach it. Instead it reads the
 * pages saved in the last few minutes in every space linked to a project and handles them.
 */
export async function watchLinkedSpaces(source: PageSource, deps: Deps, now: Date = new Date()): Promise<void> {
  const settings = await deps.settings.get();
  if (!settings.autoScanEnabled) return;
  const since = new Date(now.getTime() - WATCH_WINDOW_MS);
  for (const spaceKey of Object.keys(settings.spaceProjectMap)) {
    const ids = await source.listPageIds(spaceKey, WATCH_PAGES_PER_SPACE, since);
    await checkPages(ids, source, deps);
  }
}

/** Scheduled trigger (manifest: scheduledTrigger watch-linked-spaces, every five minutes). */
export async function onWatchSchedule(): Promise<void> {
  try {
    await watchLinkedSpaces(confluenceSource, await buildDeps());
  } catch (error) {
    console.error('[decision-ledger] linked space watch failed', error instanceof Error ? error.stack ?? error.message : error);
    throw error;
  }
}

/** Queue entry point for Load demo data: checks the demo pages right away instead of on the next run. */
export async function checkDemoPages(pageIds: string[]): Promise<void> {
  await checkPages(pageIds, confluenceSource, await buildDeps());
}
