import api, { route } from '@forge/api';
import { DEMO_ISSUES, DEMO_PAGES, DEMO_REVERSAL_PAGE, projectOptions, textToAdf, type DemoPage, type PickerOption } from './demoContent';
import { readJson } from './site';

export interface SeedResult {
  pageIds: string[];
  issueKeys: string[];
}

/** Runs after a page is created; lets the caller process the ADR log before contradicting content exists. */
export type AfterPage = (pageId: string) => Promise<void>;

const HTTP_BAD_REQUEST = 400;
const ADR_PAGE_INDEX = 0;

async function spaceIdFor(spaceKey: string): Promise<string> {
  const spaces = await readJson<{ results?: Array<{ id: string }> }>(
    await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?keys=${spaceKey}`),
    'Confluence',
  );
  const id = spaces.results?.[0]?.id;
  if (!id) throw new Error(`Confluence space ${spaceKey} was not found or you cannot see it`);
  return id;
}

async function postPage(spaceId: string, title: string, page: DemoPage): Promise<Response> {
  return (await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      spaceId,
      status: 'current',
      title,
      body: { representation: 'atlas_doc_format', value: JSON.stringify(page.adf) },
    }),
  })) as unknown as Response;
}

async function existingPageId(spaceId: string, title: string): Promise<string | null> {
  const pages = await readJson<{ results?: Array<{ id: string }> }>(
    await api.asUser().requestConfluence(route`/wiki/api/v2/spaces/${spaceId}/pages?title=${title}&limit=1`),
    'Confluence',
  );
  return pages.results?.[0]?.id ?? null;
}

/**
 * Creates a page as the admin. When the demo was already loaded into this space, the page with the same title
 * is reused, so loading the demo for a second project adds issues without duplicating pages and decisions.
 */
async function createPage(spaceId: string, page: DemoPage): Promise<string> {
  const response = await postPage(spaceId, page.title, page);
  if (response.status === HTTP_BAD_REQUEST) {
    const existing = await existingPageId(spaceId, page.title);
    if (existing) return existing;
  }
  return (await readJson<{ id: string }>(response, 'Confluence')).id;
}

async function taskTypeId(projectKey: string): Promise<string> {
  const meta = await readJson<{ issueTypes?: Array<{ id: string; name: string; subtask: boolean }> }>(
    await api.asUser().requestJira(route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`),
  );
  const types = (meta.issueTypes ?? []).filter((t) => !t.subtask);
  const chosen = types.find((t) => /^(task|задача)$/i.test(t.name)) ?? types[0];
  if (!chosen) throw new Error(`Project ${projectKey} has no issue type you can create`);
  return chosen.id;
}

async function createIssue(projectKey: string, issueTypeId: string, summary: string, description: string): Promise<string> {
  const response = await api.asUser().requestJira(route`/rest/api/3/issue`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      fields: { project: { key: projectKey }, issuetype: { id: issueTypeId }, summary, description: textToAdf(description) },
    }),
  });
  return (await readJson<{ key: string }>(response)).key;
}

async function addComment(issueKey: string, body: string): Promise<void> {
  await readJson(
    await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ body: textToAdf(body) }),
    }),
  );
}

/**
 * Creates the demo pages and issues as the signed-in admin (so the app does not ignore them as its own),
 * in an order that makes the demo deterministic: ADR log first (then `afterAdr`), the rest next,
 * and the page reversing the Safari decision last.
 */
export async function seedDemo(projectKey: string, spaceKey: string, afterAdr: AfterPage): Promise<SeedResult> {
  const spaceId = await spaceIdFor(spaceKey);
  const issueTypeId = await taskTypeId(projectKey);
  const pageIds: string[] = [];
  const issueKeys: string[] = [];

  const adrId = await createPage(spaceId, DEMO_PAGES[ADR_PAGE_INDEX]);
  pageIds.push(adrId);
  await afterAdr(adrId);

  for (const page of DEMO_PAGES.filter((_, i) => i !== ADR_PAGE_INDEX)) pageIds.push(await createPage(spaceId, page));
  for (const issue of DEMO_ISSUES) {
    const key = await createIssue(projectKey, issueTypeId, issue.summary, issue.description);
    for (const comment of issue.comments) await addComment(key, comment);
    issueKeys.push(key);
  }
  pageIds.push(await createPage(spaceId, DEMO_REVERSAL_PAGE));
  return { pageIds, issueKeys };
}

/** Projects and global spaces the admin can see, for the demo/scan pickers. */
export async function listPickerOptions(): Promise<{ projects: PickerOption[]; spaces: PickerOption[] }> {
  const [projects, spaces] = await Promise.all([
    readJson<{ values?: Array<{ key: string; name: string; projectTypeKey?: string }> }>(
      await api.asUser().requestJira(route`/rest/api/3/project/search?maxResults=50&orderBy=name`),
    ),
    readJson<{ results?: Array<{ key: string; name: string }> }>(
      await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?limit=50`),
      'Confluence',
    ),
  ]);
  return {
    projects: projectOptions(projects.values ?? []),
    spaces: (spaces.results ?? []).map((s) => ({ label: `${s.name} (${s.key})`, value: s.key })),
  };
}
