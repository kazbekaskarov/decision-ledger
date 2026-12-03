import type {
  Conflict,
  ConflictStatus,
  Decision,
  DecisionStatus,
  NewDecision,
  Settings,
  SourceType,
} from './types';

export interface DecisionFilter {
  status?: DecisionStatus[];
  q?: string;
  projectKey?: string;
  /** With projectKey: also match decisions from these Confluence spaces (the admin's space→project links). */
  linkedSpaceKeys?: string[];
  spaceKey?: string;
  sourceId?: string;
  limit?: number;
  offset?: number;
}

export interface DecisionRepo {
  insert(d: NewDecision): Promise<Decision>;
  get(id: string): Promise<Decision | null>;
  update(id: string, patch: Partial<NewDecision>): Promise<Decision>;
  list(f: DecisionFilter): Promise<Decision[]>;
  count(f: DecisionFilter): Promise<number>;
}

export type NewConflict = Omit<Conflict, 'id' | 'createdAt'>;

export interface ConflictRepo {
  insert(c: NewConflict): Promise<Conflict>;
  /** Inserts an open conflict unless one is already open for the same decision and target; null when it was. */
  insertIfNoOpen(c: NewConflict): Promise<Conflict | null>;
  get(id: string): Promise<Conflict | null>;
  update(id: string, patch: Partial<Conflict>): Promise<Conflict>;
  listForTarget(targetType: Conflict['targetType'], targetId: string, status?: ConflictStatus): Promise<Conflict[]>;
  listForDecision(decisionId: string, status?: ConflictStatus): Promise<Conflict[]>;
  listOpen(limit?: number): Promise<Conflict[]>;
}

export interface SourceRepo {
  getHash(type: SourceType, id: string): Promise<string | null>;
  setHash(type: SourceType, id: string, hash: string): Promise<void>;
  /** Atomically stores `hash` unless it is already stored; true when this caller changed it and so owns the work. */
  claimHash(type: SourceType, id: string, hash: string): Promise<boolean>;
}

export interface SettingsRepo {
  get(): Promise<Settings>;
  set(patch: Partial<Settings>): Promise<Settings>;
}

export interface UsageRepo {
  llmCallsOn(day: string): Promise<number>;
  incrementLlmCalls(day: string): Promise<number>;
}

export interface LlmRequest {
  system: string;
  user: string;
  model: 'small' | 'large';
  maxTokens: number;
}

export interface LlmClient {
  complete(req: LlmRequest): Promise<string>;
}

export interface Person {
  accountId: string;
  displayName: string;
}

export interface GraphPort {
  publishDecision(d: Decision): Promise<void>;
  peopleToLoopIn(conflict: Conflict, decision: Decision): Promise<Person[]>;
}

export interface Deps {
  decisions: DecisionRepo;
  conflicts: ConflictRepo;
  sources: SourceRepo;
  settings: SettingsRepo;
  usage: UsageRepo;
  llm: LlmClient;
  graph?: GraphPort;
  now: () => Date;
  appAccountId: string;
}

export const DEFAULT_SETTINGS: Settings = {
  autoScanEnabled: true,
  autoComment: false,
  dailyLlmQuota: 200,
  spaceProjectMap: {},
};

/** Applies the filter's non-paging conditions; shared by in-memory repos and tests. */
export function matchesFilter(d: Decision, f: DecisionFilter): boolean {
  if (f.status && !f.status.includes(d.status)) return false;
  if (f.projectKey) {
    const inProject = d.scopeProjectKey === f.projectKey;
    const inLinkedSpace = d.scopeSpaceKey !== null && (f.linkedSpaceKeys ?? []).includes(d.scopeSpaceKey);
    if (!inProject && !inLinkedSpace) return false;
  }
  if (f.spaceKey && d.scopeSpaceKey !== f.spaceKey) return false;
  if (f.sourceId && d.sourceId !== f.sourceId) return false;
  if (f.q) {
    const q = f.q.toLowerCase();
    const haystack = `${d.title} ${d.statement} ${d.tags.join(' ')}`.toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  return true;
}
