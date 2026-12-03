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
import { createVisibilityFilter } from '../core/visibility';
import { enqueueScan } from './queue';
import { parseSettingsPatch, requireAdminModule } from './admin';
import { listPickerOptions, seedDemo } from '../atlassian/demo';
import { fetchPageDoc } from '../atlassian/confluence';
import { processSource } from '../core/pipeline/extraction';
import { linkedSpaces, parseListRequest } from './listRequest';
import { getDecisionDetail, getPanelData, listDecisionsPage } from './panel';
import { buildDeps } from './runtime';
import { DEFAULT_SETTINGS } from '../core/ports';
import { utcDay } from '../core/guard';

const visible = createVisibilityFilter(createAsUserChecker());

interface ResolverRequest {
  payload: Record<string, unknown>;
  context: { accountId?: string; cloudId?: string; moduleKey?: string; extension?: Record<string, any> };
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
  return getPanelData('jira_issue', issueKey, accountOf(req), await buildDeps({ cloudId: req.context.cloudId }), visible);
});

resolver.define('getPagePanel', async (req: ResolverRequest) => {
  const pageId = str(String(req.context.extension?.content?.id ?? req.payload.pageId ?? ''), 'pageId');
  return getPanelData('confluence_page', pageId, accountOf(req), await buildDeps({ cloudId: req.context.cloudId }), visible);
});

resolver.define('listDecisions', async (req: ResolverRequest) => {
  const contextProject = req.context.extension?.project?.key;
  const filter = parseListRequest(req.payload, typeof contextProject === 'string' ? contextProject : undefined);
  const deps = await buildDeps();
  const linkedSpaceKeys = linkedSpaces((await deps.settings.get()).spaceProjectMap, filter.projectKey);
  return listDecisionsPage({ ...filter, linkedSpaceKeys }, accountOf(req), deps, visible);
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

resolver.define('getAdmin', async (req: ResolverRequest) => {
  requireAdminModule(req.context);
  const deps = await buildDeps();
  return { settings: await deps.settings.get(), llmCallsToday: await deps.usage.llmCallsOn(utcDay(deps.now())) };
});

resolver.define('getAdminOptions', async (req: ResolverRequest) => {
  requireAdminModule(req.context);
  return listPickerOptions();
});

resolver.define('updateSettings', async (req: ResolverRequest) => {
  requireAdminModule(req.context);
  const patch = parseSettingsPatch(req.payload);
  const deps = await buildDeps();
  return deps.settings.set({ ...DEFAULT_SETTINGS, ...(await deps.settings.get()), ...patch });
});

function scanTarget(payload: Record<string, unknown>): { projectKey?: string; spaceKey?: string } {
  const projectKey = typeof payload.projectKey === 'string' && payload.projectKey.trim() ? payload.projectKey.trim() : undefined;
  const spaceKey = typeof payload.spaceKey === 'string' && payload.spaceKey.trim() ? payload.spaceKey.trim() : undefined;
  return { projectKey, spaceKey };
}

resolver.define('startScan', async (req: ResolverRequest) => {
  requireAdminModule(req.context);
  const { projectKey, spaceKey } = scanTarget(req.payload);
  if (!projectKey && !spaceKey) throw new Error('Choose a project or a space to scan');
  await enqueueScan({ kind: 'scan', projectKey, spaceKey, requestedBy: accountOf(req) });
  return { queued: true };
});

resolver.define('loadDemoData', async (req: ResolverRequest) => {
  requireAdminModule(req.context);
  const { projectKey, spaceKey } = scanTarget(req.payload);
  if (!projectKey || !spaceKey) throw new Error('Choose both a project and a space for the demo data');
  const deps = await buildDeps();
  const settings = await deps.settings.get();
  await deps.settings.set({ ...settings, spaceProjectMap: { ...settings.spaceProjectMap, [spaceKey]: projectKey } });
  const seeded = await seedDemo(projectKey, spaceKey, async (pageId) => {
    await processSource(await fetchPageDoc(pageId), deps);
  });
  await enqueueScan({ kind: 'scan', projectKey, spaceKey, requestedBy: accountOf(req) });
  return { pagesCreated: seeded.pageIds.length, issuesCreated: seeded.issueKeys.length };
});

export const handler = resolver.getDefinitions();
