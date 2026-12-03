/**
 * Demo content for "Load demo data". Everything here is created as real pages/issues by the admin
 * and then goes through the normal pipeline — nothing is inserted into the ledger directly.
 * The "Add GraphQL endpoint for reports" issue is deliberately absent: judges create it to see a conflict.
 */

type Adf = { type: 'doc'; version: 1; content: unknown[] };

export interface DemoPage {
  title: string;
  adf: Adf;
}

export interface DemoIssue {
  summary: string;
  description: string;
  comments: string[];
}

const text = (t: string) => ({ type: 'text', text: t });
const p = (t: string) => ({ type: 'paragraph', content: [text(t)] });
const h = (t: string, level = 2) => ({ type: 'heading', attrs: { level }, content: [text(t)] });
const doc = (...content: unknown[]): Adf => ({ type: 'doc', version: 1, content });

let localId = 0;
const decisions = (...items: string[]) => ({
  type: 'decisionList',
  attrs: { localId: `demo-list-${++localId}` },
  content: items.map((t) => ({ type: 'decisionItem', attrs: { localId: `demo-item-${++localId}`, state: 'DECIDED' }, content: [text(t)] })),
});

/** Plain text → Jira ADF, one paragraph per blank-line-separated block. */
export function textToAdf(body: string): Adf {
  return doc(...body.split(/\n{2,}/).map((block) => p(block.trim())));
}

export const DEMO_PAGES: DemoPage[] = [
  {
    title: 'Architecture Decision Log — Payments Platform',
    adf: doc(
      p('This page records the architecture decisions of the Payments Platform team. Each entry was agreed in an architecture review.'),
      h('ADR-001 Primary datastore'),
      p('Context: the ledger service needs multi-row transactions and strong consistency for money movements.'),
      decisions('We use PostgreSQL as the primary datastore for the ledger service; MongoDB is not used for payment data.'),
      h('ADR-002 Browser support for the merchant dashboard'),
      p('Context: the v1 dashboard relies on Chromium-only APIs for card-reader pairing.'),
      decisions('We will not support Safari for the merchant dashboard v1; supported browsers are Chrome and Edge.'),
      h('ADR-003 Feature flags'),
      decisions('Every user-facing change ships behind a feature flag, and each feature flag is removed within 30 days of full rollout.'),
      h('ADR-004 API versioning'),
      decisions('Public API versioning uses the URL path (/v1, /v2); a previous version stays available for 12 months after a new one launches.'),
    ),
  },
  {
    title: 'Platform sync — meeting notes 2026-11-24',
    adf: doc(
      h('Attendees', 3),
      p('Platform team, partner integrations, SRE.'),
      h('Public API style', 3),
      p('We compared GraphQL and REST for the public Payments API. Partners asked for flexible reporting queries.'),
      p('Decision: we will not adopt GraphQL for the public API. We stay with REST, because HTTP caching and per-key rate limiting are much simpler with REST and every partner already integrates via REST.'),
      h('Open questions', 3),
      p('Should we offer a bulk export endpoint for reports? Maybe a CSV export could cover most partner needs — to be discussed next week.'),
    ),
  },
  {
    title: 'Payments API guidelines',
    adf: doc(
      p('Guidelines every team follows when changing the public Payments API.'),
      h('Errors'),
      p('We agreed that all API errors use RFC 7807 problem+json responses with a stable error code field.'),
      h('Rate limiting'),
      p('Rate limits are enforced per API key at the gateway. Teams must not add their own throttling inside services.'),
      h('Ideas for later'),
      p('We might try request signing for webhooks next quarter; nothing is decided yet.'),
    ),
  },
];

export const DEMO_REVERSAL_PAGE: DemoPage = {
  title: 'Merchant dashboard — browser support update (December)',
  adf: doc(
    p('Usage data from November shows that 31% of merchants open the dashboard on iPads.'),
    p('Decision: starting with dashboard v1.3 we will support Safari 17 and later, because the card-reader pairing now works through WebHID fallbacks and iPad merchants are a third of our users.'),
    p('Owner: merchant dashboard team. Rollout behind the safari-support feature flag.'),
  ),
};

export const DEMO_ISSUES: DemoIssue[] = [
  {
    summary: 'Choose primary datastore for the ledger service',
    description: 'We need to pick the datastore for the new ledger service before the January milestone.',
    comments: [
      'Benchmarks are attached. Both options meet the latency target.',
      'Agreed in the architecture review: we go with PostgreSQL, because MongoDB lacks the multi-document transactional guarantees we need for payments.',
    ],
  },
  {
    summary: 'Spike: evaluate MongoDB as the event store for the ledger service',
    description: 'Proposal: store ledger events in MongoDB collections to get flexible schemas and fast writes. Timebox: 3 days.',
    comments: [],
  },
  {
    summary: 'Clean up feature flags for checkout v2',
    description: 'Checkout v2 reached 100% rollout on Nov 2. The flags checkout-v2-ui and checkout-v2-3ds are still in the code.',
    comments: ['Per our feature flag policy these have to be removed by Dec 2.'],
  },
  {
    summary: 'Merchant dashboard browser support matrix',
    description: 'Document which browsers QA must test for the dashboard v1 release.',
    comments: ['Safari is out of scope for v1 as decided in the ADR log; QA covers Chrome and Edge only.'],
  },
  {
    summary: 'Introduce /v2 for the refunds API',
    description: 'Refunds need a breaking change to support partial captures. The new endpoints go under /v2/refunds following our API versioning rules.',
    comments: ['/v1/refunds stays available for 12 months after /v2 launches, then we remove it.'],
  },
  {
    summary: 'Per-key rate limits on the public API gateway',
    description: 'Partners reported inconsistent 429 responses between services.',
    comments: ['Decision: rate limits are enforced only at the gateway, per API key, with a default of 100 requests per second.'],
  },
];

export interface PickerOption {
  label: string;
  value: string;
}

/** Jira projects for the admin pickers. Product Discovery projects are left out: they do not show issue panels. */
export function projectOptions(projects: Array<{ key: string; name: string; projectTypeKey?: string }>): PickerOption[] {
  return projects
    .filter((p) => p.projectTypeKey !== 'product_discovery')
    .map((p) => ({ label: `${p.name} (${p.key})`, value: p.key }));
}
