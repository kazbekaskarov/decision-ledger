import api, { route } from '@forge/api';
import type { SourceDoc } from '../core/types';
import { pageToDoc, recentPageIds, type ConfluencePageJson, type PageListEntry } from './confluenceMapping';
import { getBaseUrl, readJson } from './site';

const spaceKeyCache = new Map<string, string>();

async function spaceKeyFor(spaceId: string): Promise<string> {
  const cached = spaceKeyCache.get(spaceId);
  if (cached) return cached;
  const response = await api.asApp().requestConfluence(route`/wiki/api/v2/spaces/${spaceId}`);
  const space = await readJson<{ key: string }>(response, 'Confluence');
  spaceKeyCache.set(spaceId, space.key);
  return space.key;
}

export async function fetchPageDoc(pageId: string): Promise<SourceDoc> {
  const response = await api
    .asApp()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`);
  const page = await readJson<ConfluencePageJson & { spaceId: string }>(response, 'Confluence');
  return pageToDoc(page, await spaceKeyFor(page.spaceId), await getBaseUrl());
}

/** The space's most recently modified pages (up to `limit`); with `since`, only those saved at or after it. */
export async function listSpacePageIds(spaceKey: string, limit: number, since?: Date): Promise<string[]> {
  const spaces = await readJson<{ results?: Array<{ id: string }> }>(
    await api.asApp().requestConfluence(route`/wiki/api/v2/spaces?keys=${spaceKey}`),
    'Confluence',
  );
  const spaceId = spaces.results?.[0]?.id;
  if (!spaceId) return [];
  const pages = await readJson<{ results?: PageListEntry[] }>(
    await api.asApp().requestConfluence(route`/wiki/api/v2/spaces/${spaceId}/pages?limit=${limit}&sort=-modified-date`),
    'Confluence',
  );
  const results = pages.results ?? [];
  return since ? recentPageIds(results, since) : results.map((p) => p.id);
}
