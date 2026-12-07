import { describe, expect, it } from 'vitest';
import { issueToDocs } from '../../src/atlassian/jiraMapping';
import { pageToDoc, recentPageIds } from '../../src/atlassian/confluenceMapping';

const BASE = 'https://kazbekaskarov.atlassian.net';

const adf = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

const issue = {
  id: '10001',
  key: 'ACME-7',
  fields: {
    summary: 'Add GraphQL endpoint for reports',
    description: adf('We need nested queries for the dashboard.'),
    updated: '2026-12-05T10:00:00.000+0000',
    project: { key: 'ACME' },
    reporter: { accountId: 'user-1' },
    comment: {
      comments: [
        {
          id: '20001',
          body: adf('Decision: we will cache reports for 10 minutes.'),
          author: { accountId: 'user-2' },
          updated: '2026-12-05T11:00:00.000+0000',
        },
      ],
    },
  },
};

describe('issueToDocs', () => {
  it('maps the issue summary and description to an issue doc', () => {
    const [doc] = issueToDocs(issue, BASE);
    expect(doc).toMatchObject({
      type: 'jira_issue',
      id: 'ACME-7',
      url: `${BASE}/browse/ACME-7`,
      title: 'Add GraphQL endpoint for reports',
      projectKey: 'ACME',
      authorAccountId: 'user-1',
      updatedAt: '2026-12-05T10:00:00.000+0000',
    });
    expect(doc.text).toBe('Add GraphQL endpoint for reports\nWe need nested queries for the dashboard.');
  });

  it('maps each comment to its own doc linked to the parent issue', () => {
    const [, comment] = issueToDocs(issue, BASE);
    expect(comment).toMatchObject({
      type: 'jira_comment',
      id: 'ACME-7#20001',
      url: `${BASE}/browse/ACME-7?focusedCommentId=20001`,
      parentIssueKey: 'ACME-7',
      authorAccountId: 'user-2',
      projectKey: 'ACME',
    });
    expect(comment.text).toBe('Decision: we will cache reports for 10 minutes.');
  });

  it('handles an issue with no description or comments', () => {
    const bare = { key: 'ACME-8', fields: { summary: 'Empty', project: { key: 'ACME' }, updated: 'x' } };
    const docs = issueToDocs(bare, BASE);
    expect(docs).toHaveLength(1);
    expect(docs[0].text).toBe('Empty');
  });
});

describe('pageToDoc', () => {
  it('maps a v2 page with ADF body', () => {
    const page = {
      id: '131218',
      title: 'Architecture decisions',
      version: { authorId: 'user-3', createdAt: '2026-12-01T09:00:00.000Z' },
      body: { atlas_doc_format: { value: JSON.stringify(adf('We will not adopt GraphQL.')) } },
      _links: { webui: '/spaces/ARCH/pages/131218/Architecture+decisions' },
    };
    const doc = pageToDoc(page, 'ARCH', BASE);
    expect(doc).toMatchObject({
      type: 'confluence_page',
      id: '131218',
      url: `${BASE}/wiki/spaces/ARCH/pages/131218/Architecture+decisions`,
      title: 'Architecture decisions',
      spaceKey: 'ARCH',
      authorAccountId: 'user-3',
      updatedAt: '2026-12-01T09:00:00.000Z',
    });
    expect(doc.text).toBe('Architecture decisions\nWe will not adopt GraphQL.');
    expect(doc.adf).toEqual(adf('We will not adopt GraphQL.'));
  });

  it('tolerates a missing or invalid body', () => {
    const doc = pageToDoc({ id: '1', title: 'T', body: { atlas_doc_format: { value: '{broken' } } }, 'S', BASE);
    expect(doc.text).toBe('T');
    expect(doc.adf).toBeUndefined();
  });
});

describe('recentPageIds', () => {
  const since = new Date('2026-12-08T09:50:00Z');

  it('keeps pages whose latest version was saved at or after the cutoff', () => {
    const results = [
      { id: '1', version: { createdAt: '2026-12-08T09:59:00Z' } },
      { id: '2', version: { createdAt: '2026-12-08T09:50:00Z' } },
      { id: '3', version: { createdAt: '2026-12-08T09:49:59Z' } },
    ];
    expect(recentPageIds(results, since)).toEqual(['1', '2']);
  });

  it('skips pages without a readable version date', () => {
    expect(recentPageIds([{ id: '1' }, { id: '2', version: { createdAt: 'not a date' } }], since)).toEqual([]);
  });
});
