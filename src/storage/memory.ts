import { randomUUID } from 'node:crypto';
import {
  DEFAULT_SETTINGS,
  matchesFilter,
  type ConflictRepo,
  type DecisionRepo,
  type Deps,
  type LlmClient,
  type SettingsRepo,
  type SourceRepo,
  type UsageRepo,
} from '../core/ports';
import type { Conflict, Decision, Settings } from '../core/types';

function memoryDecisions(): DecisionRepo {
  const rows = new Map<string, Decision>();
  const filtered = (f: Parameters<DecisionRepo['list']>[0]) =>
    [...rows.values()].filter((d) => matchesFilter(d, f)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return {
    async insert(d) {
      const saved: Decision = { ...d, id: randomUUID(), createdAt: new Date().toISOString() };
      rows.set(saved.id, saved);
      return saved;
    },
    async get(id) {
      return rows.get(id) ?? null;
    },
    async update(id, patch) {
      const current = rows.get(id);
      if (!current) throw new Error(`Decision ${id} not found`);
      const next = { ...current, ...patch };
      rows.set(id, next);
      return next;
    },
    async list(f) {
      const offset = f.offset ?? 0;
      return filtered(f).slice(offset, f.limit === undefined ? undefined : offset + f.limit);
    },
    async count(f) {
      return filtered(f).length;
    },
  };
}

function memoryConflicts(): ConflictRepo {
  const rows = new Map<string, Conflict>();
  const all = () => [...rows.values()];
  return {
    async insert(c) {
      const saved: Conflict = { ...c, id: randomUUID(), createdAt: new Date().toISOString() };
      rows.set(saved.id, saved);
      return saved;
    },
    async insertIfNoOpen(c) {
      // No await between the check and the write, so concurrent callers cannot both insert.
      const twin = all().some((o) => o.status === 'open' && o.decisionId === c.decisionId && o.targetType === c.targetType && o.targetId === c.targetId);
      if (twin) return null;
      const saved: Conflict = { ...c, status: 'open', id: randomUUID(), createdAt: new Date().toISOString() };
      rows.set(saved.id, saved);
      return saved;
    },
    async get(id) {
      return rows.get(id) ?? null;
    },
    async update(id, patch) {
      const current = rows.get(id);
      if (!current) throw new Error(`Conflict ${id} not found`);
      const next = { ...current, ...patch };
      rows.set(id, next);
      return next;
    },
    async listForTarget(targetType, targetId, status) {
      return all().filter(
        (c) => c.targetType === targetType && c.targetId === targetId && (!status || c.status === status),
      );
    },
    async listForDecision(decisionId, status) {
      return all().filter((c) => c.decisionId === decisionId && (!status || c.status === status));
    },
    async listOpen(limit) {
      return all().filter((c) => c.status === 'open').slice(0, limit);
    },
  };
}

function memorySources(): SourceRepo {
  const hashes = new Map<string, string>();
  return {
    async getHash(type, id) {
      return hashes.get(`${type}:${id}`) ?? null;
    },
    async setHash(type, id, hash) {
      hashes.set(`${type}:${id}`, hash);
    },
    async claimHash(type, id, hash) {
      const key = `${type}:${id}`;
      if (hashes.get(key) === hash) return false;
      hashes.set(key, hash);
      return true;
    },
  };
}

function memorySettings(): SettingsRepo {
  let settings: Settings = { ...DEFAULT_SETTINGS, spaceProjectMap: {} };
  return {
    async get() {
      return settings;
    },
    async set(patch) {
      settings = { ...settings, ...patch };
      return settings;
    },
  };
}

function memoryUsage(): UsageRepo {
  const counts = new Map<string, number>();
  return {
    async llmCallsOn(day) {
      return counts.get(day) ?? 0;
    },
    async incrementLlmCalls(day) {
      const next = (counts.get(day) ?? 0) + 1;
      counts.set(day, next);
      return next;
    },
  };
}

const unconfiguredLlm: LlmClient = {
  async complete() {
    throw new Error('No LLM configured for memory deps');
  },
};

export function createMemoryDeps(overrides: Partial<Deps> = {}): Deps {
  return {
    decisions: memoryDecisions(),
    conflicts: memoryConflicts(),
    sources: memorySources(),
    settings: memorySettings(),
    usage: memoryUsage(),
    llm: unconfiguredLlm,
    now: () => new Date(),
    appAccountId: 'app-account',
    ...overrides,
  };
}
