import { getAppAccountId } from '../atlassian/site';
import type { Deps } from '../core/ports';
import { createForgeLlm } from '../llm/forge';
import { createSqlDeps } from '../storage/sql';

/** Production dependencies for handlers: Forge SQL storage, Forge LLM, and the app's own account id. */
export async function buildDeps(): Promise<Deps> {
  return createSqlDeps(createForgeLlm(), await getAppAccountId());
}
