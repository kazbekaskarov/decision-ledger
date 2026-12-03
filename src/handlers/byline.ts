import { buildDeps } from './runtime';
import { getPanelData } from './panel';
import type { VisibilityFilter } from '../core/visibility';
import { bylineTitle } from '../core/bylineTitle';

interface DynamicPropertiesPayload {
  extension?: { content?: { id?: string | number } };
  context?: { extension?: { content?: { id?: string | number } } };
}

/**
 * Counts only, computed as the app: the reader is already viewing the page, and no decision text is
 * returned here — the full cards come from `getPagePanel`, which filters by the reader's access.
 */
const countEverything: VisibilityFilter = async (_accountId, decisions) => decisions;

/** `dynamicProperties` handler for the Confluence byline item. */
export async function bylineProperties(payload: DynamicPropertiesPayload): Promise<{ title: string; tooltip: string }> {
  const pageId = payload.extension?.content?.id ?? payload.context?.extension?.content?.id;
  if (pageId === undefined) return { title: 'Decisions', tooltip: 'Decision Ledger' };
  try {
    const data = await getPanelData('confluence_page', String(pageId), 'app', await buildDeps(), countEverything);
    const title = bylineTitle({ recorded: data.recorded.length, candidates: data.candidates.length, conflicts: data.conflicts.length });
    return { title, tooltip: 'Decisions recorded in this page and conflicts with earlier decisions' };
  } catch (error) {
    console.error('[decision-ledger] byline properties failed', error instanceof Error ? error.message : error);
    return { title: 'Decisions', tooltip: 'Decision Ledger' };
  }
}
