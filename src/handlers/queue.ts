import { Queue } from '@forge/events';
import Resolver from '@forge/resolver';
import { MAX_SCAN_DOCS } from '../config';
import { fetchPageDoc, listSpacePageIds } from '../atlassian/confluence';
import { fetchIssueDocs, listProjectIssueKeys } from '../atlassian/jira';
import { scanSources } from '../core/pipeline/extraction';
import type { SourceDoc } from '../core/types';
import { buildDeps } from './runtime';

export interface ScanRequest {
  kind: 'scan';
  projectKey?: string;
  spaceKey?: string;
  requestedBy: string;
}

export const scanQueue = new Queue({ key: 'scan-queue' });

export async function enqueueScan(request: ScanRequest): Promise<void> {
  await scanQueue.push([{ body: { ...request } }]);
}

/** Bulk scan of one project and/or space, capped at MAX_SCAN_DOCS documents per run. */
export async function runScan(request: ScanRequest): Promise<void> {
  const deps = await buildDeps();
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
  const summary = await scanSources(ownDocsRemoved, deps);
  console.info('[decision-ledger] scan finished', JSON.stringify({ ...request, ...summary }));
}

const consumer = new Resolver();
consumer.define('scan', async (req: { payload: ScanRequest }) => runScan(req.payload));

/** Queue consumer for `scan-queue` (manifest: consumer.resolver.method = scan). */
export const scanConsumer = consumer.getDefinitions();
