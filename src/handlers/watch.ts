import { fetchPageDoc, listSpacePageIds } from '../atlassian/confluence';
import type { Deps } from '../core/ports';
import type { SourceDoc } from '../core/types';
import { buildDeps } from './runtime';
import { handleDocs } from './triggers';

/** Most recently modified pages read per linked space on each scheduled run. */
export const WATCH_PAGES_PER_SPACE = 10;

export interface PageSource {
  listPageIds(spaceKey: string, limit: number): Promise<string[]>;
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
 * recently modified pages of every space linked to a project and handles the ones that changed.
 */
export async function watchLinkedSpaces(source: PageSource, deps: Deps): Promise<void> {
  const settings = await deps.settings.get();
  if (!settings.autoScanEnabled) return;
  for (const spaceKey of Object.keys(settings.spaceProjectMap)) {
    const ids = await source.listPageIds(spaceKey, WATCH_PAGES_PER_SPACE);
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
