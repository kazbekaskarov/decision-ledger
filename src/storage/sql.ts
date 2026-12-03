import { randomUUID } from 'node:crypto';
import { sql, type UpdateQueryResponse } from '@forge/sql';
import {
  DEFAULT_SETTINGS,
  type ConflictRepo,
  type DecisionRepo,
  type Deps,
  type LlmClient,
  type SettingsRepo,
  type SourceRepo,
  type UsageRepo,
} from '../core/ports';
import type { Conflict, Decision, Settings } from '../core/types';
import { runMigrations } from './migrations';
import {
  CONFLICT_COLUMNS,
  DECISION_COLUMNS,
  buildDecisionWhere,
  conflictOpenKey,
  conflictToRow,
  decisionToRow,
  rowToConflict,
  rowToDecision,
  type ConflictRow,
  type DecisionRow,
} from './sqlMapping';

async function query<T>(statement: string, params: unknown[] = []): Promise<T[]> {
  await runMigrations();
  const result = await sql.prepare<T>(statement).bindParams(...params).execute();
  return (result.rows as T[]) ?? [];
}

/** Runs an INSERT/UPDATE/DELETE and returns how many rows it changed. */
async function mutate(statement: string, params: unknown[]): Promise<number> {
  await runMigrations();
  const result = await sql.prepare<UpdateQueryResponse>(statement).bindParams(...params).execute();
  return result.rows?.affectedRows ?? 0;
}

const placeholders = (n: number) => Array.from({ length: n }, () => '?').join(', ');

function sqlDecisions(): DecisionRepo {
  async function get(id: string): Promise<Decision | null> {
    const rows = await query<DecisionRow>('SELECT * FROM decisions WHERE id = ?', [id]);
    return rows[0] ? rowToDecision(rows[0]) : null;
  }
  return {
    async insert(d) {
      const saved: Decision = { ...d, id: randomUUID(), createdAt: new Date().toISOString() };
      const row = decisionToRow(saved);
      await query(
        `INSERT INTO decisions (${DECISION_COLUMNS.join(', ')}) VALUES (${placeholders(DECISION_COLUMNS.length)})`,
        DECISION_COLUMNS.map((c) => row[c]),
      );
      return saved;
    },
    get,
    async update(id, patch) {
      const current = await get(id);
      if (!current) throw new Error(`Decision ${id} not found`);
      const next: Decision = { ...current, ...patch, id: current.id, createdAt: current.createdAt };
      const row = decisionToRow(next);
      const columns = DECISION_COLUMNS.filter((c) => c !== 'id' && c !== 'created_at');
      await query(`UPDATE decisions SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [
        ...columns.map((c) => row[c]),
        id,
      ]);
      return next;
    },
    async list(f) {
      const { clause, params } = buildDecisionWhere(f);
      const limit = Math.max(0, Math.min(f.limit ?? 500, 500));
      const offset = Math.max(0, f.offset ?? 0);
      const rows = await query<DecisionRow>(
        `SELECT * FROM decisions ${clause} ORDER BY created_at DESC LIMIT ${limit} OFFSET ${offset}`,
        params,
      );
      return rows.map(rowToDecision);
    },
    async count(f) {
      const { clause, params } = buildDecisionWhere(f);
      const rows = await query<{ n: number }>(`SELECT COUNT(*) AS n FROM decisions ${clause}`, params);
      return Number(rows[0]?.n ?? 0);
    },
  };
}

function sqlConflicts(): ConflictRepo {
  async function get(id: string): Promise<Conflict | null> {
    const rows = await query<ConflictRow>('SELECT * FROM conflicts WHERE id = ?', [id]);
    return rows[0] ? rowToConflict(rows[0]) : null;
  }
  return {
    async insert(c) {
      const saved: Conflict = { ...c, id: randomUUID(), createdAt: new Date().toISOString() };
      const row = conflictToRow(saved);
      await query(
        `INSERT INTO conflicts (${CONFLICT_COLUMNS.join(', ')}) VALUES (${placeholders(CONFLICT_COLUMNS.length)})`,
        CONFLICT_COLUMNS.map((col) => row[col]),
      );
      return saved;
    },
    async insertIfNoOpen(c) {
      const saved: Conflict = { ...c, status: 'open', id: randomUUID(), createdAt: new Date().toISOString() };
      const row = conflictToRow(saved);
      const inserted = await mutate(
        `INSERT IGNORE INTO conflicts (${CONFLICT_COLUMNS.join(', ')}) VALUES (${placeholders(CONFLICT_COLUMNS.length)})`,
        CONFLICT_COLUMNS.map((col) => row[col]),
      );
      return inserted > 0 ? saved : null;
    },
    get,
    async update(id, patch) {
      const current = await get(id);
      if (!current) throw new Error(`Conflict ${id} not found`);
      const next: Conflict = { ...current, ...patch, id: current.id, createdAt: current.createdAt };
      await query('UPDATE conflicts SET status = ?, resolved_by = ?, explanation = ?, open_key = ? WHERE id = ?', [
        next.status,
        next.resolvedBy,
        next.explanation,
        conflictOpenKey(next),
        id,
      ]);
      return next;
    },
    async listForTarget(targetType, targetId, status) {
      const rows = await query<ConflictRow>(
        `SELECT * FROM conflicts WHERE target_type = ? AND target_id = ?${status ? ' AND status = ?' : ''} ORDER BY created_at DESC`,
        status ? [targetType, targetId, status] : [targetType, targetId],
      );
      return rows.map(rowToConflict);
    },
    async listForDecision(decisionId, status) {
      const rows = await query<ConflictRow>(
        `SELECT * FROM conflicts WHERE decision_id = ?${status ? ' AND status = ?' : ''} ORDER BY created_at DESC`,
        status ? [decisionId, status] : [decisionId],
      );
      return rows.map(rowToConflict);
    },
    async listOpen(limit = 100) {
      const safe = Math.max(1, Math.min(limit, 500));
      const rows = await query<ConflictRow>(
        `SELECT * FROM conflicts WHERE status = 'open' ORDER BY created_at DESC LIMIT ${safe}`,
      );
      return rows.map(rowToConflict);
    },
  };
}

function sqlSources(): SourceRepo {
  return {
    async getHash(type, id) {
      const rows = await query<{ hash: string }>(
        'SELECT hash FROM processed_sources WHERE source_type = ? AND source_id = ?',
        [type, id],
      );
      return rows[0]?.hash ?? null;
    },
    async setHash(type, id, hash) {
      await query(
        'INSERT INTO processed_sources (source_type, source_id, hash) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE hash = VALUES(hash)',
        [type, id, hash],
      );
    },
    async claimHash(type, id, hash) {
      // Each statement is atomic per row, so of two concurrent claims for the same hash only one changes a row.
      const updated = await mutate(
        'UPDATE processed_sources SET hash = ? WHERE source_type = ? AND source_id = ? AND hash <> ?',
        [hash, type, id, hash],
      );
      if (updated > 0) return true;
      const inserted = await mutate('INSERT IGNORE INTO processed_sources (source_type, source_id, hash) VALUES (?, ?, ?)', [
        type,
        id,
        hash,
      ]);
      return inserted > 0;
    },
  };
}

function sqlSettings(): SettingsRepo {
  async function get(): Promise<Settings> {
    const rows = await query<{ body: string }>('SELECT body FROM settings WHERE id = 1');
    if (!rows[0]) return { ...DEFAULT_SETTINGS, spaceProjectMap: {} };
    try {
      return { ...DEFAULT_SETTINGS, ...(JSON.parse(rows[0].body) as Partial<Settings>) };
    } catch {
      return { ...DEFAULT_SETTINGS, spaceProjectMap: {} };
    }
  }
  return {
    get,
    async set(patch) {
      const next = { ...(await get()), ...patch };
      await query('INSERT INTO settings (id, body) VALUES (1, ?) ON DUPLICATE KEY UPDATE body = VALUES(body)', [
        JSON.stringify(next),
      ]);
      return next;
    },
  };
}

function sqlUsage(): UsageRepo {
  return {
    async llmCallsOn(day) {
      const rows = await query<{ calls: number }>('SELECT calls FROM llm_usage WHERE day = ?', [day]);
      return Number(rows[0]?.calls ?? 0);
    },
    async incrementLlmCalls(day) {
      await query('INSERT INTO llm_usage (day, calls) VALUES (?, 1) ON DUPLICATE KEY UPDATE calls = calls + 1', [day]);
      const rows = await query<{ calls: number }>('SELECT calls FROM llm_usage WHERE day = ?', [day]);
      return Number(rows[0]?.calls ?? 0);
    },
  };
}

export function createSqlDeps(llm: LlmClient, appAccountId: string): Deps {
  return {
    decisions: sqlDecisions(),
    conflicts: sqlConflicts(),
    sources: sqlSources(),
    settings: sqlSettings(),
    usage: sqlUsage(),
    llm,
    now: () => new Date(),
    appAccountId,
  };
}
