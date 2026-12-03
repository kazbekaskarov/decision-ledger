import type { DecisionFilter } from '../core/ports';
import type { Conflict, Decision } from '../core/types';

export interface DecisionRow {
  id: string;
  title: string;
  statement: string;
  rationale: string | null;
  status: string;
  source_type: string;
  source_id: string;
  source_url: string;
  source_excerpt: string;
  scope_project_key: string | null;
  scope_space_key: string | null;
  tags: string;
  decided_by: string | null;
  decided_at: string | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
  superseded_by: string | null;
  supersedes: string | null;
  confidence: number | null;
  created_at: string;
}

export const DECISION_COLUMNS: Array<keyof DecisionRow> = [
  'id', 'title', 'statement', 'rationale', 'status', 'source_type', 'source_id', 'source_url', 'source_excerpt',
  'scope_project_key', 'scope_space_key', 'tags', 'decided_by', 'decided_at', 'confirmed_by', 'confirmed_at',
  'superseded_by', 'supersedes', 'confidence', 'created_at',
];

function parseTags(raw: string): string[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value.filter((t): t is string => typeof t === 'string') : [];
  } catch {
    return [];
  }
}

export function decisionToRow(d: Decision): DecisionRow {
  return {
    id: d.id,
    title: d.title,
    statement: d.statement,
    rationale: d.rationale,
    status: d.status,
    source_type: d.sourceType,
    source_id: d.sourceId,
    source_url: d.sourceUrl,
    source_excerpt: d.sourceExcerpt,
    scope_project_key: d.scopeProjectKey,
    scope_space_key: d.scopeSpaceKey,
    tags: JSON.stringify(d.tags),
    decided_by: d.decidedBy,
    decided_at: d.decidedAt,
    confirmed_by: d.confirmedBy,
    confirmed_at: d.confirmedAt,
    superseded_by: d.supersededBy,
    supersedes: d.supersedes,
    confidence: d.confidence,
    created_at: d.createdAt,
  };
}

export function rowToDecision(r: DecisionRow): Decision {
  return {
    id: r.id,
    title: r.title,
    statement: r.statement,
    rationale: r.rationale,
    status: r.status as Decision['status'],
    sourceType: r.source_type as Decision['sourceType'],
    sourceId: r.source_id,
    sourceUrl: r.source_url,
    sourceExcerpt: r.source_excerpt,
    scopeProjectKey: r.scope_project_key,
    scopeSpaceKey: r.scope_space_key,
    tags: parseTags(r.tags),
    decidedBy: r.decided_by,
    decidedAt: r.decided_at,
    confirmedBy: r.confirmed_by,
    confirmedAt: r.confirmed_at,
    supersededBy: r.superseded_by,
    supersedes: r.supersedes,
    confidence: r.confidence === null || r.confidence === undefined ? null : Number(r.confidence),
    createdAt: r.created_at,
  };
}

export interface ConflictRow {
  id: string;
  decision_id: string;
  target_type: string;
  target_id: string;
  target_url: string;
  explanation: string;
  target_excerpt: string;
  status: string;
  created_at: string;
  resolved_by: string | null;
  /** decision|targetType|targetId while open, else null; a unique index on it refuses a second open twin. */
  open_key: string | null;
}

export const CONFLICT_COLUMNS: Array<keyof ConflictRow> = [
  'id', 'decision_id', 'target_type', 'target_id', 'target_url', 'explanation', 'target_excerpt', 'status',
  'created_at', 'resolved_by', 'open_key',
];

export function conflictOpenKey(c: Pick<Conflict, 'decisionId' | 'targetType' | 'targetId' | 'status'>): string | null {
  return c.status === 'open' ? `${c.decisionId}|${c.targetType}|${c.targetId}` : null;
}

export function conflictToRow(c: Conflict): ConflictRow {
  return {
    id: c.id,
    decision_id: c.decisionId,
    target_type: c.targetType,
    target_id: c.targetId,
    target_url: c.targetUrl,
    explanation: c.explanation,
    target_excerpt: c.targetExcerpt,
    status: c.status,
    created_at: c.createdAt,
    resolved_by: c.resolvedBy,
    open_key: conflictOpenKey(c),
  };
}

export function rowToConflict(r: ConflictRow): Conflict {
  return {
    id: r.id,
    decisionId: r.decision_id,
    targetType: r.target_type as Conflict['targetType'],
    targetId: r.target_id,
    targetUrl: r.target_url,
    explanation: r.explanation,
    targetExcerpt: r.target_excerpt,
    status: r.status as Conflict['status'],
    createdAt: r.created_at,
    resolvedBy: r.resolved_by,
  };
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Builds a parameterised WHERE clause; values never appear in the SQL text. */
export function buildDecisionWhere(f: DecisionFilter): { clause: string; params: unknown[] } {
  const parts: string[] = [];
  const params: unknown[] = [];
  if (f.status && f.status.length > 0) {
    parts.push(`status IN (${f.status.map(() => '?').join(', ')})`);
    params.push(...f.status);
  }
  if (f.projectKey) {
    const spaces = f.linkedSpaceKeys ?? [];
    if (spaces.length > 0) {
      parts.push(`(scope_project_key = ? OR scope_space_key IN (${spaces.map(() => '?').join(', ')}))`);
      params.push(f.projectKey, ...spaces);
    } else {
      parts.push('scope_project_key = ?');
      params.push(f.projectKey);
    }
  }
  if (f.spaceKey) {
    parts.push('scope_space_key = ?');
    params.push(f.spaceKey);
  }
  if (f.sourceId) {
    parts.push('source_id = ?');
    params.push(f.sourceId);
  }
  if (f.q) {
    const like = `%${escapeLike(f.q.toLowerCase())}%`;
    parts.push('(LOWER(title) LIKE ? OR LOWER(statement) LIKE ? OR LOWER(tags) LIKE ?)');
    params.push(like, like, like);
  }
  return { clause: parts.length ? `WHERE ${parts.join(' AND ')}` : '', params };
}
