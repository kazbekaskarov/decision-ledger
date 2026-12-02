import { adfToText } from '../core/adf';
import type { SourceDoc } from '../core/types';

export interface ConfluencePageJson {
  id: string;
  title?: string;
  version?: { authorId?: string; createdAt?: string };
  body?: { atlas_doc_format?: { value?: string } };
  _links?: { webui?: string };
}

function parseAdf(value: string | undefined): unknown {
  if (!value) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

export function pageToDoc(page: ConfluencePageJson, spaceKey: string, baseUrl: string): SourceDoc {
  const title = page.title ?? '';
  const adf = parseAdf(page.body?.atlas_doc_format?.value);
  const body = adfToText(adf);
  return {
    type: 'confluence_page',
    id: page.id,
    url: page._links?.webui ? `${baseUrl}/wiki${page._links.webui}` : `${baseUrl}/wiki/pages/viewpage.action?pageId=${page.id}`,
    title,
    text: [title, body].filter(Boolean).join('\n'),
    adf,
    spaceKey,
    authorAccountId: page.version?.authorId,
    updatedAt: page.version?.createdAt ?? '',
  };
}
