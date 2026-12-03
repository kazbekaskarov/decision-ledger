import api, { route } from '@forge/api';
import type { GraphPort } from '../core/ports';
import { readJson } from './site';
import { createTwgPort } from './twg';

/**
 * Teamwork Graph port for user-invoked functions: queries run as the calling user, so the graph
 * returns only people and objects that user may see.
 */
export function createForgeTwgPort(cloudId: string, appAccountId: string): GraphPort {
  return createTwgPort({
    cloudId,
    appAccountId,
    request: async (query, variables) => {
      const response = await api.asUser().requestTeamworkGraph(query, variables);
      return readJson<unknown>(response);
    },
    issueIdOf: async (issueKey) => {
      const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary`);
      if (!response.ok) return null;
      return (await readJson<{ id: string }>(response)).id;
    },
  });
}
