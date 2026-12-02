import { adfToText } from '../core/adf';
import type { SourceDoc } from '../core/types';

interface JiraComment {
  id?: string;
  body?: unknown;
  author?: { accountId?: string };
  updated?: string;
}

export interface JiraIssueJson {
  key: string;
  fields?: {
    summary?: string;
    description?: unknown;
    updated?: string;
    project?: { key?: string };
    reporter?: { accountId?: string };
    comment?: { comments?: JiraComment[] };
  };
}

/** One doc for the issue (summary + description) and one per comment, so each decision links to its exact source. */
export function issueToDocs(issue: JiraIssueJson, baseUrl: string): SourceDoc[] {
  const f = issue.fields ?? {};
  const summary = f.summary ?? '';
  const description = adfToText(f.description);
  const projectKey = f.project?.key;
  const issueUrl = `${baseUrl}/browse/${issue.key}`;

  const docs: SourceDoc[] = [
    {
      type: 'jira_issue',
      id: issue.key,
      url: issueUrl,
      title: summary,
      text: [summary, description].filter(Boolean).join('\n'),
      adf: f.description,
      projectKey,
      authorAccountId: f.reporter?.accountId,
      updatedAt: f.updated ?? '',
    },
  ];

  for (const comment of f.comment?.comments ?? []) {
    if (!comment.id) continue;
    docs.push({
      type: 'jira_comment',
      id: `${issue.key}#${comment.id}`,
      url: `${issueUrl}?focusedCommentId=${comment.id}`,
      title: summary,
      text: adfToText(comment.body),
      adf: comment.body,
      projectKey,
      authorAccountId: comment.author?.accountId,
      updatedAt: comment.updated ?? f.updated ?? '',
      parentIssueKey: issue.key,
    });
  }
  return docs;
}
