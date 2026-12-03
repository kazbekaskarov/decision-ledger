import { getAppAccountId } from '../atlassian/site';
import { createForgeTwgPort } from '../atlassian/twgForge';
import type { Deps } from '../core/ports';
import { createForgeLlm } from '../llm/forge';
import { createSqlDeps } from '../storage/sql';

/**
 * Production dependencies for handlers: Forge SQL storage, Forge LLM, and the app's own account id.
 * Pass the caller's cloudId from a user-invoked resolver to add the Teamwork Graph port (it queries as that user).
 */
export async function buildDeps(options: { cloudId?: string } = {}): Promise<Deps> {
  const appAccountId = await getAppAccountId();
  const deps = createSqlDeps(createForgeLlm(), appAccountId);
  return options.cloudId ? { ...deps, graph: createForgeTwgPort(options.cloudId, appAccountId) } : deps;
}
