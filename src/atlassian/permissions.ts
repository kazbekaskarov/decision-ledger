import api, { route } from '@forge/api';
import type { SourceType } from '../core/types';
import type { SourceAccessChecker } from '../core/visibility';

/** Asks Jira/Confluence, as the given user, whether they can open the source; 403/404 means no. */
export function createAsUserChecker(): SourceAccessChecker {
  return {
    async canView(accountId: string, type: SourceType, sourceId: string): Promise<boolean> {
      if (type === 'manual') return true;
      if (type === 'jira_issue' || type === 'jira_comment') {
        const issueKey = sourceId.split('#')[0];
        const r = await api.asUser(accountId).requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary`);
        return r.ok;
      }
      const r = await api.asUser(accountId).requestConfluence(route`/wiki/api/v2/pages/${sourceId}`);
      return r.ok;
    },
  };
}
