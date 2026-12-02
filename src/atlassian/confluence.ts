import api, { route } from '@forge/api';
import type { SourceDoc } from '../core/types';
import { pageToDoc, type ConfluencePageJson } from './confluenceMapping';
import { getBaseUrl, readJson } from './site';

const spaceKeyCache = new Map<string, string>();

async function spaceKeyFor(spaceId: string): Promise<string> {
  const cached = spaceKeyCache.get(spaceId);
  if (cached) return cached;
  const response = await api.asApp().requestConfluence(route`/wiki/api/v2/spaces/${spaceId}`);
  const space = await readJson<{ key: string }>(response);
  spaceKeyCache.set(spaceId, space.key);
  return space.key;
}

export async function fetchPageDoc(pageId: string): Promise<SourceDoc> {
  const response = await api
    .asApp()
    .requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=atlas_doc_format`);
  const page = await readJson<ConfluencePageJson & { spaceId: string }>(response);
  return pageToDoc(page, await spaceKeyFor(page.spaceId), await getBaseUrl());
}

export async function listSpacePageIds(spaceKey: string, limit: number): Promise<string[]> {
  const spaces = await readJson<{ results?: Array<{ id: string }> }>(
    await api.asApp().requestConfluence(route`/wiki/api/v2/spaces?keys=${spaceKey}`),
  );
  const spaceId = spaces.results?.[0]?.id;
  if (!spaceId) return [];
  const pages = await readJson<{ results?: Array<{ id: string }> }>(
    await api.asApp().requestConfluence(route`/wiki/api/v2/spaces/${spaceId}/pages?limit=${limit}&sort=-modified-date`),
  );
  return (pages.results ?? []).map((p) => p.id);
}
