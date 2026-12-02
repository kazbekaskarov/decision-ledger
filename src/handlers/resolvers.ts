import Resolver from '@forge/resolver';
import { createAsUserChecker } from '../atlassian/permissions';
import {
  acceptConflictAsChange,
  confirmDecision,
  dismissConflict,
  editDecision,
  rejectDecision,
  supersedeDecision,
} from '../core/lifecycle';
import type { DecisionStatus } from '../core/types';
import { createVisibilityFilter } from '../core/visibility';
import { enqueueScan } from './queue';
import { getDecisionDetail, getPanelData, listDecisionsPage } from './panel';
import { buildDeps } from './runtime';
import { DEFAULT_SETTINGS } from '../core/ports';
import { utcDay } from '../core/guard';

const visible = createVisibilityFilter(createAsUserChecker());

interface ResolverRequest {
  payload: Record<string, unknown>;
  context: { accountId?: string; extension?: Record<string, any> };
}

function accountOf(req: ResolverRequest): string {
  const accountId = req.context.accountId;
  if (!accountId) throw new Error('This action requires a signed-in user');
  return accountId;
}

function str(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`Missing ${name}`);
  return value;
}

const resolver = new Resolver();

resolver.define('getIssuePanel', async (req: ResolverRequest) => {
  const issueKey = str(req.context.extension?.issue?.key ?? req.payload.issueKey, 'issueKey');
  return getPanelData('jira_issue', issueKey, accountOf(req), await buildDeps(), visible);
});

resolver.define('getPagePanel', async (req: ResolverRequest) => {
  const pageId = str(String(req.context.extension?.content?.id ?? req.payload.pageId ?? ''), 'pageId');
  return getPanelData('confluence_page', pageId, accountOf(req), await buildDeps(), visible);
});

resolver.define('listDecisions', async (req: ResolverRequest) => {
  const p = req.payload;
  const status = Array.isArray(p.status) ? (p.status as DecisionStatus[]) : undefined;
  return listDecisionsPage(
    {
      status,
      q: typeof p.q === 'string' && p.q.trim() ? p.q.trim() : undefined,
      projectKey: typeof p.projectKey === 'string' ? p.projectKey : undefined,
      limit: Math.min(Number(p.limit ?? 20), 100),
      offset: Math.max(Number(p.offset ?? 0), 0),
    },
    accountOf(req),
    await buildDeps(),
    visible,
  );
});

resolver.define('getDecision', async (req: ResolverRequest) =>
  getDecisionDetail(str(req.payload.id, 'id'), accountOf(req), await buildDeps(), visible),
);

resolver.define('confirmDecision', async (req: ResolverRequest) =>
  confirmDecision(str(req.payload.id, 'id'), accountOf(req), await buildDeps()),
);

resolver.define('rejectDecision', async (req: ResolverRequest) =>
  rejectDecision(str(req.payload.id, 'id'), accountOf(req), await buildDeps()),
);

resolver.define('editDecision', async (req: ResolverRequest) => {
  const p = req.payload;
  return editDecision(
    str(p.id, 'id'),
    {
      title: typeof p.title === 'string' ? p.title : undefined,
      statement: typeof p.statement === 'string' ? p.statement : undefined,
      rationale: typeof p.rationale === 'string' ? p.rationale : undefined,
    },
    accountOf(req),
    await buildDeps(),
  );
});

resolver.define('supersedeDecision', async (req: ResolverRequest) =>
  supersedeDecision(str(req.payload.id, 'id'), str(req.payload.statement, 'statement'), accountOf(req), await buildDeps()),
);

resolver.define('dismissConflict', async (req: ResolverRequest) =>
  dismissConflict(str(req.payload.id, 'id'), accountOf(req), await buildDeps()),
);

resolver.define('acceptConflictAsChange', async (req: ResolverRequest) =>
  acceptConflictAsChange(str(req.payload.id, 'id'), accountOf(req), await buildDeps()),
);

resolver.define('getAdmin', async () => {
  const deps = await buildDeps();
  return { settings: await deps.settings.get(), llmCallsToday: await deps.usage.llmCallsOn(utcDay(deps.now())) };
});

resolver.define('updateSettings', async (req: ResolverRequest) => {
  const p = req.payload;
  const patch: Record<string, unknown> = {};
  if (p.autoScanEnabled !== undefined) {
    if (typeof p.autoScanEnabled !== 'boolean') throw new Error('autoScanEnabled must be boolean');
    patch.autoScanEnabled = p.autoScanEnabled;
  }
  if (p.autoComment !== undefined) {
    if (typeof p.autoComment !== 'boolean') throw new Error('autoComment must be boolean');
    patch.autoComment = p.autoComment;
  }
  if (p.dailyLlmQuota !== undefined) {
    const q = Number(p.dailyLlmQuota);
    if (!Number.isInteger(q) || q < 0 || q > 5000) throw new Error('dailyLlmQuota must be an integer 0–5000');
    patch.dailyLlmQuota = q;
  }
  const deps = await buildDeps();
  return deps.settings.set({ ...DEFAULT_SETTINGS, ...(await deps.settings.get()), ...patch });
});

resolver.define('startScan', async (req: ResolverRequest) => {
  const projectKey = typeof req.payload.projectKey === 'string' ? req.payload.projectKey.trim() : undefined;
  const spaceKey = typeof req.payload.spaceKey === 'string' ? req.payload.spaceKey.trim() : undefined;
  if (!projectKey && !spaceKey) throw new Error('Choose a project or a space to scan');
  await enqueueScan({ kind: 'scan', projectKey: projectKey || undefined, spaceKey: spaceKey || undefined, requestedBy: accountOf(req) });
  return { queued: true };
});

export const handler = resolver.getDefinitions();
