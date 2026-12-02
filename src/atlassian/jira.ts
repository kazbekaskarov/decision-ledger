import api, { route } from '@forge/api';
import type { SourceDoc } from '../core/types';
import { issueToDocs, type JiraIssueJson } from './jiraMapping';
import { getBaseUrl, readJson } from './site';

const ISSUE_FIELDS = 'summary,description,comment,project,updated,reporter';

export async function fetchIssueDocs(issueKey: string): Promise<SourceDoc[]> {
  const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=${ISSUE_FIELDS}`);
  const issue = await readJson<JiraIssueJson>(response);
  return issueToDocs(issue, await getBaseUrl());
}

export async function listProjectIssueKeys(projectKey: string, limit: number): Promise<string[]> {
  const response = await api.asApp().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jql: `project = "${projectKey.replace(/"/g, '')}" ORDER BY updated DESC`,
      maxResults: limit,
      fields: ['key'],
    }),
  });
  const result = await readJson<{ issues?: Array<{ key: string }> }>(response);
  return (result.issues ?? []).map((i) => i.key);
}

export async function postComment(issueKey: string, adfBody: unknown): Promise<void> {
  const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: adfBody }),
  });
  await readJson(response);
}
