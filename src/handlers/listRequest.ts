import type { DecisionFilter } from '../core/ports';
import type { DecisionStatus } from '../core/types';

const STATUSES: readonly DecisionStatus[] = ['candidate', 'active', 'superseded', 'rejected'];
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;
const MAX_QUERY_CHARS = 200;

export type ListRequest = DecisionFilter & { limit: number; offset: number };

function intOr(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : fallback;
}

/**
 * Validates a `listDecisions` payload. On a project page the project comes from the page context,
 * never from the payload, so a caller cannot widen the scope.
 */
export function parseListRequest(payload: Record<string, unknown>, contextProjectKey: string | undefined): ListRequest {
  const status = Array.isArray(payload.status)
    ? payload.status.filter((s): s is DecisionStatus => STATUSES.includes(s as DecisionStatus))
    : [];
  const q = typeof payload.q === 'string' ? payload.q.trim().slice(0, MAX_QUERY_CHARS) : '';
  const payloadProject = typeof payload.projectKey === 'string' && payload.projectKey.trim() ? payload.projectKey.trim() : undefined;

  return {
    status: status.length > 0 ? status : undefined,
    q: q || undefined,
    projectKey: contextProjectKey ?? payloadProject,
    limit: Math.min(Math.max(intOr(payload.limit ?? DEFAULT_LIMIT, DEFAULT_LIMIT), 1), MAX_LIMIT),
    offset: Math.max(intOr(payload.offset ?? 0, 0), 0),
  };
}

/** Confluence spaces the admin linked to this project. */
export function linkedSpaces(map: Record<string, string>, projectKey: string | undefined): string[] {
  if (!projectKey) return [];
  return Object.entries(map)
    .filter(([, project]) => project === projectKey)
    .map(([space]) => space);
}
