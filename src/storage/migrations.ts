import { migrationRunner } from '@forge/sql';

/** Ordered, append-only schema migrations. Never edit an entry once deployed; add a new one. */
export const MIGRATIONS: Array<[name: string, statement: string]> = [
  [
    'v001_create_decisions',
    `CREATE TABLE IF NOT EXISTS decisions (
      id VARCHAR(36) PRIMARY KEY,
      title VARCHAR(255) NOT NULL,
      statement TEXT NOT NULL,
      rationale TEXT NULL,
      status VARCHAR(16) NOT NULL,
      source_type VARCHAR(32) NOT NULL,
      source_id VARCHAR(255) NOT NULL,
      source_url TEXT NOT NULL,
      source_excerpt TEXT NOT NULL,
      scope_project_key VARCHAR(64) NULL,
      scope_space_key VARCHAR(255) NULL,
      tags TEXT NOT NULL,
      decided_by VARCHAR(128) NULL,
      decided_at VARCHAR(40) NULL,
      confirmed_by VARCHAR(128) NULL,
      confirmed_at VARCHAR(40) NULL,
      superseded_by VARCHAR(36) NULL,
      supersedes VARCHAR(36) NULL,
      confidence DOUBLE NULL,
      created_at VARCHAR(40) NOT NULL
    )`,
  ],
  ['v002_idx_decisions_status', 'CREATE INDEX idx_decisions_status ON decisions (status)'],
  ['v003_idx_decisions_source', 'CREATE INDEX idx_decisions_source ON decisions (source_id)'],
  ['v004_idx_decisions_project', 'CREATE INDEX idx_decisions_project ON decisions (scope_project_key)'],
  [
    'v005_create_conflicts',
    `CREATE TABLE IF NOT EXISTS conflicts (
      id VARCHAR(36) PRIMARY KEY,
      decision_id VARCHAR(36) NOT NULL,
      target_type VARCHAR(32) NOT NULL,
      target_id VARCHAR(255) NOT NULL,
      target_url TEXT NOT NULL,
      explanation TEXT NOT NULL,
      target_excerpt TEXT NOT NULL,
      status VARCHAR(24) NOT NULL,
      created_at VARCHAR(40) NOT NULL,
      resolved_by VARCHAR(128) NULL
    )`,
  ],
  ['v006_idx_conflicts_target', 'CREATE INDEX idx_conflicts_target ON conflicts (target_type, target_id)'],
  ['v007_idx_conflicts_decision', 'CREATE INDEX idx_conflicts_decision ON conflicts (decision_id)'],
  [
    'v008_create_processed_sources',
    `CREATE TABLE IF NOT EXISTS processed_sources (
      source_type VARCHAR(32) NOT NULL,
      source_id VARCHAR(255) NOT NULL,
      hash VARCHAR(64) NOT NULL,
      PRIMARY KEY (source_type, source_id)
    )`,
  ],
  [
    'v009_create_settings',
    `CREATE TABLE IF NOT EXISTS settings (
      id INT PRIMARY KEY,
      body TEXT NOT NULL
    )`,
  ],
  [
    'v010_create_llm_usage',
    `CREATE TABLE IF NOT EXISTS llm_usage (
      day VARCHAR(10) PRIMARY KEY,
      calls INT NOT NULL
    )`,
  ],
  ['v011_conflicts_open_key', 'ALTER TABLE conflicts ADD COLUMN open_key VARCHAR(400) NULL'],
  ['v012_uq_conflicts_open_key', 'CREATE UNIQUE INDEX uq_conflicts_open_key ON conflicts (open_key)'],
];

const MIGRATION_ATTEMPTS = 4;
const MIGRATION_RETRY_MS = 1500;

/**
 * Runs `run` up to `attempts` times, waiting `delayMs` between tries. Right after install several
 * invocations migrate at once; the losers fail on a step another one just applied, and a retry skips
 * the steps that are already recorded.
 */
export async function retryConcurrent(run: () => Promise<void>, attempts: number, delayMs: number): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (error) {
      if (attempt >= attempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

let migrated: Promise<void> | null = null;

/** Applies pending migrations once per function instance. */
export function runMigrations(): Promise<void> {
  if (!migrated) {
    migrated = retryConcurrent(
      async () => {
        let runner = migrationRunner;
        for (const [name, statement] of MIGRATIONS) runner = runner.enqueue(name, statement);
        await runner.run();
      },
      MIGRATION_ATTEMPTS,
      MIGRATION_RETRY_MS,
    ).catch((error: unknown) => {
      migrated = null;
      throw error;
    });
  }
  return migrated;
}
