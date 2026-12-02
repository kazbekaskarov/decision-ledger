import { fetchPageDoc } from '../atlassian/confluence';
import { fetchIssueDocs, postComment } from '../atlassian/jira';
import type { Deps } from '../core/ports';
import { checkSource } from '../core/pipeline/contradiction';
import { processSource } from '../core/pipeline/extraction';
import type { SourceDoc } from '../core/types';
import { buildDeps } from './runtime';

interface JiraIssueEvent {
  atlassianId?: string;
  issue?: { key?: string };
  comment?: { id?: string };
}

interface ConfluencePageEvent {
  atlassianId?: string;
  content?: { id?: string };
}

/**
 * Extracts decisions from every doc (unchanged ones are skipped by hash),
 * then checks only the issue itself and the comment that triggered the event for contradictions.
 */
export async function handleDocs(docs: SourceDoc[], checkIds: Set<string>, deps: Deps): Promise<void> {
  for (const doc of docs) {
    if (doc.authorAccountId === deps.appAccountId) continue;
    const extracted = await processSource(doc, deps);
    if (checkIds.has(doc.id) && extracted.status === 'processed') {
      await checkSource(doc, deps, postComment);
    }
  }
}

export async function onJiraIssueEvent(event: JiraIssueEvent): Promise<void> {
  const issueKey = event.issue?.key;
  if (!issueKey) return;
  const deps = await buildDeps();
  if (event.atlassianId === deps.appAccountId) return;
  const docs = await fetchIssueDocs(issueKey);
  const checkIds = new Set([issueKey]);
  if (event.comment?.id) checkIds.add(`${issueKey}#${event.comment.id}`);
  await handleDocs(docs, checkIds, deps);
}

export async function onConfluencePageEvent(event: ConfluencePageEvent): Promise<void> {
  const pageId = event.content?.id;
  if (!pageId) return;
  const deps = await buildDeps();
  if (event.atlassianId === deps.appAccountId) return;
  const doc = await fetchPageDoc(String(pageId));
  await handleDocs([doc], new Set([doc.id]), deps);
}
