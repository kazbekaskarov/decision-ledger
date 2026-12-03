export type DecisionStatus = 'candidate' | 'active' | 'superseded' | 'rejected';

export type SourceType =
  | 'confluence_decision_item'
  | 'confluence_page'
  | 'jira_issue'
  | 'jira_comment'
  | 'manual';

export interface Decision {
  id: string;
  title: string;
  statement: string;
  rationale: string | null;
  status: DecisionStatus;
  sourceType: SourceType;
  sourceId: string;
  sourceUrl: string;
  sourceExcerpt: string;
  scopeProjectKey: string | null;
  scopeSpaceKey: string | null;
  tags: string[];
  decidedBy: string | null;
  decidedAt: string | null;
  confirmedBy: string | null;
  confirmedAt: string | null;
  supersededBy: string | null;
  supersedes: string | null;
  confidence: number | null;
  createdAt: string;
}

export type NewDecision = Omit<Decision, 'id' | 'createdAt'>;

export type ConflictStatus = 'open' | 'dismissed' | 'accepted_as_change';

export interface Conflict {
  id: string;
  decisionId: string;
  targetType: 'jira_issue' | 'confluence_page';
  targetId: string;
  targetUrl: string;
  explanation: string;
  targetExcerpt: string;
  status: ConflictStatus;
  createdAt: string;
  resolvedBy: string | null;
}

export interface SourceDoc {
  type: SourceType;
  id: string;
  url: string;
  title: string;
  text: string;
  adf?: unknown;
  projectKey?: string;
  spaceKey?: string;
  authorAccountId?: string;
  updatedAt: string;
  parentIssueKey?: string;
}

export interface Settings {
  autoScanEnabled: boolean;
  autoComment: boolean;
  dailyLlmQuota: number;
  spaceProjectMap: Record<string, string>;
  /** Outcome of the most recent bulk scan, shown on the admin page. */
  lastScan?: ScanStatus;
}

export interface ScanStatus {
  state: 'running' | 'done' | 'failed';
  target: string;
  at: string;
  summary: { processed: number; unchanged: number; deferred: number; created: number } | null;
  error: string | null;
}
