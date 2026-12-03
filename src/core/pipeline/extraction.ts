import { clipTitle } from '../text';
import { MAX_SCAN_DOCS } from '../../config';
import { extractNativeDecisions } from '../adf';
import { findDuplicate } from '../dedupe';
import { buildExtractionPrompt, parseExtraction } from '../extract';
import { canCallLlm, recordLlmCall } from '../guard';
import { contentHash } from '../hash';
import type { Deps } from '../ports';
import type { NewDecision, SourceDoc } from '../types';

export type ProcessResult = { status: 'processed' | 'unchanged' | 'deferred' | 'empty'; created: number };

export interface ScanSummary {
  processed: number;
  unchanged: number;
  deferred: number;
  created: number;
}

const EXTRACTION_MAX_TOKENS = 2000;

function baseDecision(doc: SourceDoc): Omit<NewDecision, 'title' | 'statement' | 'rationale' | 'status' | 'sourceType' | 'sourceExcerpt' | 'tags' | 'confidence'> {
  return {
    sourceId: doc.id,
    sourceUrl: doc.url,
    scopeProjectKey: doc.projectKey ?? null,
    scopeSpaceKey: doc.spaceKey ?? null,
    decidedBy: doc.authorAccountId ?? null,
    decidedAt: doc.updatedAt,
    confirmedBy: null,
    confirmedAt: null,
    supersededBy: null,
    supersedes: null,
  };
}

async function insertUnlessDuplicate(decision: NewDecision, deps: Deps): Promise<boolean> {
  const existing = await deps.decisions.list({ status: ['candidate', 'active', 'superseded'] });
  if (findDuplicate(decision.statement, existing)) return false;
  await deps.decisions.insert(decision);
  return true;
}

export async function processSource(doc: SourceDoc, deps: Deps): Promise<ProcessResult> {
  if (!doc.text.trim()) return { status: 'empty', created: 0 };

  const hash = contentHash(doc.text);
  // Claim before the LLM work so that concurrent events for the same content run it once.
  if (!(await deps.sources.claimHash(doc.type, doc.id, hash))) return { status: 'unchanged', created: 0 };
  try {
    const result = await extractClaimed(doc, deps);
    if (result.status === 'deferred') await deps.sources.setHash(doc.type, doc.id, UNCLAIMED);
    return result;
  } catch (error) {
    await deps.sources.setHash(doc.type, doc.id, UNCLAIMED);
    throw error;
  }
}

/** Stored instead of a content hash to let the next event or scan process the document again. */
const UNCLAIMED = '';

async function extractClaimed(doc: SourceDoc, deps: Deps): Promise<ProcessResult> {
  let created = 0;
  const now = deps.now().toISOString();

  for (const native of extractNativeDecisions(doc.adf)) {
    const inserted = await insertUnlessDuplicate(
      {
        ...baseDecision(doc),
        title: clipTitle(native.statement),
        statement: native.statement,
        rationale: null,
        status: 'active',
        sourceType: 'confluence_decision_item',
        sourceExcerpt: native.excerpt,
        tags: [],
        confidence: null,
        confirmedAt: now,
      },
      deps,
    );
    if (inserted) created++;
  }

  if (!(await canCallLlm(deps))) return { status: 'deferred', created };

  const prompt = buildExtractionPrompt(doc);
  await recordLlmCall(deps);
  const raw = await deps.llm.complete({ ...prompt, model: 'small', maxTokens: EXTRACTION_MAX_TOKENS });

  for (const found of parseExtraction(raw, doc.text)) {
    const inserted = await insertUnlessDuplicate(
      {
        ...baseDecision(doc),
        title: found.title,
        statement: found.statement,
        rationale: found.rationale,
        status: 'candidate',
        sourceType: doc.type,
        sourceExcerpt: found.excerpt,
        tags: found.tags,
        confidence: found.confidence,
      },
      deps,
    );
    if (inserted) created++;
  }

  return { status: 'processed', created };
}

export async function scanSources(docs: SourceDoc[], deps: Deps): Promise<ScanSummary> {
  const summary: ScanSummary = { processed: 0, unchanged: 0, deferred: 0, created: 0 };
  for (const doc of docs.slice(0, MAX_SCAN_DOCS)) {
    const result = await processSource(doc, deps);
    summary.created += result.created;
    if (result.status === 'unchanged') summary.unchanged++;
    else if (result.status === 'deferred') summary.deferred++;
    else summary.processed++;
  }
  return summary;
}
