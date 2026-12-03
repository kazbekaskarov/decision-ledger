import { fetchPageDoc } from '../atlassian/confluence';
import { fetchIssueDocs, postComment } from '../atlassian/jira';
import type { Deps } from '../core/ports';
import { checkSource } from '../core/pipeline/contradiction';
import { contentHash } from '../core/hash';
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
    console.info('[decision-ledger] extracted', JSON.stringify({ id: doc.id, ...extracted }));
    if (checkIds.has(doc.id) && extracted.status !== 'empty') await checkOnce(doc, deps);
  }
}

/**
 * Checks each version of a document once, whichever event or scan extracted it. A failed or
 * quota-skipped check releases its claim so a later event can run it.
 */
async function checkOnce(doc: SourceDoc, deps: Deps): Promise<void> {
  const key = `${doc.id}@check`;
  if (!(await deps.sources.claimHash(doc.type, key, contentHash(doc.text)))) return;
  try {
    const checked = await checkSource(doc, deps, postComment);
    console.info('[decision-ledger] checked', JSON.stringify({ id: doc.id, ...checked }));
    if (checked.skipped === 'quota') await deps.sources.setHash(doc.type, key, '');
  } catch (error) {
    await deps.sources.setHash(doc.type, key, '');
    throw error;
  }
}

async function logged(name: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    console.error(`[decision-ledger] ${name} failed`, error instanceof Error ? error.stack ?? error.message : error);
    throw error;
  }
}

export async function onJiraIssueEvent(event: JiraIssueEvent): Promise<void> {
  console.info('[decision-ledger] jira event', event.issue?.key);
  return logged('jira event', () => handleJiraIssueEvent(event));
}

async function handleJiraIssueEvent(event: JiraIssueEvent): Promise<void> {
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
  console.info('[decision-ledger] confluence event', event.content?.id);
  return logged('confluence event', () => handleConfluencePageEvent(event));
}

async function handleConfluencePageEvent(event: ConfluencePageEvent): Promise<void> {
  const pageId = event.content?.id;
  if (!pageId) return;
  const deps = await buildDeps();
  if (event.atlassianId === deps.appAccountId) return;
  const doc = await fetchPageDoc(String(pageId));
  await handleDocs([doc], new Set([doc.id]), deps);
}
