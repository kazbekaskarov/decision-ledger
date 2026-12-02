import type { LlmClient, LlmRequest } from '../src/core/ports';
import type { SourceDoc } from '../src/core/types';

/** Records every request and answers with the next scripted response (or a responder function). */
export class FakeLlm implements LlmClient {
  readonly calls: LlmRequest[] = [];
  constructor(private readonly respond: (req: LlmRequest) => string = () => '{"decisions":[]}') {}

  async complete(req: LlmRequest): Promise<string> {
    this.calls.push(req);
    return this.respond(req);
  }
}

export function makeDoc(overrides: Partial<SourceDoc> = {}): SourceDoc {
  return {
    type: 'jira_issue',
    id: 'ACME-1',
    url: 'https://example.atlassian.net/browse/ACME-1',
    title: 'Storage choice',
    text: 'Decision: we will use Postgres, not MongoDB, because of reporting joins.',
    projectKey: 'ACME',
    authorAccountId: 'user-1',
    updatedAt: '2026-12-03T10:00:00Z',
    ...overrides,
  };
}

export function extractionResponse(
  items: Array<{ title: string; statement: string; excerpt: string; confidence?: number }>,
): string {
  return JSON.stringify({
    decisions: items.map((i) => ({ rationale: null, tags: ['storage'], confidence: 0.9, ...i })),
  });
}
