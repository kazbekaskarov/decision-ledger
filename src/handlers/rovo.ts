import { createAsUserChecker } from '../atlassian/permissions';
import type { Deps } from '../core/ports';
import { createVisibilityFilter, type VisibilityFilter } from '../core/visibility';
import {
  checkTextForConflicts,
  getDecisionForRovo,
  listOpenConflictsForRovo,
  proposeDecision,
  searchDecisions,
  type ActionPayload,
} from './rovoActions';
import { buildDeps } from './runtime';

/** Forge passes the invoking user as `principal` in the function's second argument. */
interface InvocationContext {
  principal?: { accountId?: string };
}

const visible = createVisibilityFilter(createAsUserChecker());

type Action = (payload: ActionPayload, accountId: string, deps: Deps, visible: VisibilityFilter) => Promise<string>;

function rovoAction(name: string, action: Action) {
  return async (payload: ActionPayload, context?: InvocationContext): Promise<string> => {
    const accountId = context?.principal?.accountId;
    if (!accountId) return JSON.stringify({ error: 'This action needs a signed-in user.' });
    try {
      return await action(payload, accountId, await buildDeps(), visible);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unexpected error';
      console.error(`[decision-ledger] rovo ${name} failed`, message);
      return JSON.stringify({ error: message });
    }
  };
}

export const searchDecisionsAction = rovoAction('search-decisions', searchDecisions);
export const getDecisionAction = rovoAction('get-decision', getDecisionForRovo);
export const checkTextForConflictsAction = rovoAction('check-text-for-conflicts', checkTextForConflicts);
export const listOpenConflictsAction = rovoAction('list-open-conflicts', listOpenConflictsForRovo);
export const proposeDecisionAction = rovoAction('propose-decision', (payload, accountId, deps) => proposeDecision(payload, accountId, deps));
