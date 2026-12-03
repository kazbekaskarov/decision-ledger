import type { GraphPort, Person } from '../core/ports';
import type { Conflict, Decision, SourceType } from '../core/types';

/** Runs a Teamwork Graph GraphQL query and returns the parsed JSON body. */
export type TwgRequest = (query: string, variables: Record<string, unknown>) => Promise<unknown>;

export interface TwgOptions {
  request: TwgRequest;
  cloudId: string;
  appAccountId: string;
  /** Numeric Jira issue id for an issue key, or null when the issue cannot be found. */
  issueIdOf(issueKey: string): Promise<string | null>;
}

const MAX_PEOPLE = 5;
const USER_FIELDS = '... on AtlassianUser { accountId name }';

/** Curated Teamwork Graph fields used here; each is queried separately so one failure does not hide the others. */
const QUERIES = {
  confluencePageContributors: `query decisionLedger_pageContributors($id: ID!) { confluencePageContributors(id: $id, first: 25) { edges { node { ${USER_FIELDS} } } } }`,
  confluencePageOwners: `query decisionLedger_pageOwners($id: ID!) { confluencePageOwners(id: $id, first: 25) { edges { node { ${USER_FIELDS} } } } }`,
  jiraWorkItemComments: `query decisionLedger_issueCommenters($id: ID!) { jiraWorkItemComments(id: $id, first: 25) { edges { node { ... on JiraWorkItemComment { author { ${USER_FIELDS} } } } } } }`,
} as const;

type Field = keyof typeof QUERIES;

function toPerson(value: unknown): Person | null {
  const u = value as { accountId?: unknown; name?: unknown } | null;
  if (!u || typeof u.accountId !== 'string' || !u.accountId) return null;
  return { accountId: u.accountId, displayName: typeof u.name === 'string' && u.name ? u.name : u.accountId };
}

/** Users in a curated connection's nodes (or the nodes' comment authors). Errors and empty results give []. */
export function parsePeople(body: unknown, field: Field): Person[] {
  const edges = (body as { data?: Record<string, { edges?: Array<{ node?: unknown }> }> } | null)?.data?.[field]?.edges;
  if (!Array.isArray(edges)) return [];
  return edges
    .map((edge) => {
      const node = edge?.node as { author?: unknown } | undefined;
      return toPerson(field === 'jiraWorkItemComments' ? node?.author : node);
    })
    .filter((p): p is Person => p !== null);
}

interface GraphTarget {
  kind: 'page' | 'issue';
  id: string;
}

function sourceTarget(type: SourceType, sourceId: string): GraphTarget | null {
  const base = sourceId.split('#')[0];
  if (type === 'confluence_page' || type === 'confluence_decision_item') return { kind: 'page', id: base };
  if (type === 'jira_issue' || type === 'jira_comment') return { kind: 'issue', id: base };
  return null;
}

/**
 * Teamwork Graph port. Reads people connected to a decision's source and to the conflicting work
 * (page contributors and owners, issue commenters) as the calling user. Writing decisions into the graph
 * needs a `graph:connector` connection that an admin creates per site, so `publishDecision` does nothing.
 */
export function createTwgPort(options: TwgOptions): GraphPort {
  const { request, cloudId, appAccountId, issueIdOf } = options;

  async function ask(field: Field, ari: string): Promise<Person[]> {
    try {
      return parsePeople(await request(QUERIES[field], { id: ari }), field);
    } catch (error) {
      console.warn('[decision-ledger] Teamwork Graph query failed', field, error instanceof Error ? error.message : error);
      return [];
    }
  }

  async function peopleOf(target: GraphTarget): Promise<Person[]> {
    if (target.kind === 'page') {
      const ari = `ari:cloud:confluence:${cloudId}:page/${target.id}`;
      return [...(await ask('confluencePageContributors', ari)), ...(await ask('confluencePageOwners', ari))];
    }
    const issueId = await issueIdOf(target.id).catch(() => null);
    return issueId ? ask('jiraWorkItemComments', `ari:cloud:jira:${cloudId}:issue/${issueId}`) : [];
  }

  return {
    async publishDecision() {
      // Intentionally empty: see the comment above createTwgPort.
    },

    async peopleToLoopIn(conflict: Conflict, decision: Decision): Promise<Person[]> {
      const targets = [
        sourceTarget(decision.sourceType, decision.sourceId),
        { kind: conflict.targetType === 'confluence_page' ? 'page' : 'issue', id: conflict.targetId } as GraphTarget,
      ].filter((t): t is GraphTarget => t !== null);

      const seen = new Set<string>([appAccountId]);
      const people: Person[] = [];
      for (const target of targets) {
        for (const person of await peopleOf(target)) {
          if (seen.has(person.accountId)) continue;
          seen.add(person.accountId);
          people.push(person);
        }
      }
      return people.slice(0, MAX_PEOPLE);
    },
  };
}
