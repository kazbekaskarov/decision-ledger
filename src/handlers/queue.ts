import { Queue, type AsyncEvent } from '@forge/events';
import { MAX_SCAN_DOCS } from '../config';
import { fetchPageDoc, listSpacePageIds } from '../atlassian/confluence';
import { fetchIssueDocs, listProjectIssueKeys } from '../atlassian/jira';
import { scanSources, type ScanSummary } from '../core/pipeline/extraction';
import { withScanStatus } from '../core/scanStatus';
import type { SourceDoc } from '../core/types';
import { buildDeps } from './runtime';
import { checkDemoPages } from './watch';

export type ScanRequest = {
  kind: 'scan';
  projectKey?: string;
  spaceKey?: string;
  requestedBy: string;
};

/** Extract from and check these Confluence pages, in order (used by Load demo data). */
export type PageCheckRequest = { kind: 'pages'; pageIds: string[] };

type QueueRequest = ScanRequest | PageCheckRequest;

export const scanQueue = new Queue<QueueRequest>({ key: 'scan-queue' });

export async function enqueueScan(request: ScanRequest): Promise<void> {
  await scanQueue.push({ body: { ...request } });
}

export async function enqueuePageCheck(pageIds: string[]): Promise<void> {
  await scanQueue.push({ body: { kind: 'pages', pageIds: [...pageIds] } });
}

/** Bulk scan of one project and/or space, capped at MAX_SCAN_DOCS documents per run. */
export async function runScan(request: ScanRequest): Promise<void> {
  const deps = await buildDeps();
  const target = [request.projectKey && `project ${request.projectKey}`, request.spaceKey && `space ${request.spaceKey}`]
    .filter(Boolean)
    .join(' + ');
  const summary = await withScanStatus(deps, target, () => collectAndScan(request, deps));
  console.info('[decision-ledger] scan finished', JSON.stringify({ ...request, ...summary }));
}

async function collectAndScan(request: ScanRequest, deps: Awaited<ReturnType<typeof buildDeps>>): Promise<ScanSummary> {
  const docs: SourceDoc[] = [];

  if (request.spaceKey) {
    for (const id of await listSpacePageIds(request.spaceKey, MAX_SCAN_DOCS)) {
      if (docs.length >= MAX_SCAN_DOCS) break;
      docs.push(await fetchPageDoc(id));
    }
  }
  if (request.projectKey) {
    for (const key of await listProjectIssueKeys(request.projectKey, MAX_SCAN_DOCS)) {
      if (docs.length >= MAX_SCAN_DOCS) break;
      docs.push(...(await fetchIssueDocs(key)));
    }
  }

  const ownDocsRemoved = docs.filter((d) => d.authorAccountId !== deps.appAccountId);
  return scanSources(ownDocsRemoved, deps);
}

/** Queue consumer for `scan-queue` (manifest: consumer.function = scan-consumer-fn); the pushed request is `event.body`. */
export async function scanConsumer(event: AsyncEvent<QueueRequest>): Promise<void> {
  if (event.body.kind === 'pages') await checkDemoPages(event.body.pageIds);
  else await runScan(event.body);
}
