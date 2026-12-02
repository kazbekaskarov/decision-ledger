import { z } from 'zod';
import { MIN_CONFLICT_CONFIDENCE } from '../config';
import { excerptInSource, truncate } from './text';
import type { Decision, SourceDoc } from './types';

export interface Verdict {
  decisionId: string;
  kind: 'conflict' | 'reversal' | 'none';
  confidence: number;
  explanation: string;
  targetExcerpt: string;
}

const verdictSchema = z.object({
  decisionId: z.string().min(1),
  kind: z.enum(['conflict', 'reversal', 'none']),
  confidence: z.number().min(0).max(1),
  explanation: z.string().min(1),
  targetExcerpt: z.string().min(1),
});

const SYSTEM_PROMPT = `You check whether new Jira or Confluence content contradicts decisions a team has already made.
For each listed decision, judge the content:
- "conflict": the content proposes or does work that goes against the decision, without saying the decision changed.
- "reversal": the content explicitly states that the decision has been changed or revoked (a new decision replaces it).
- "none": no contradiction.
Only report a conflict or reversal when the contradiction is clear and specific; when unsure, use "none".
Return ONLY JSON: {"verdicts":[{"decisionId":string,"kind":"conflict"|"reversal"|"none","confidence":number,"explanation":string,"targetExcerpt":string}]}.
- decisionId: exactly one of the ids in square brackets.
- explanation: one or two sentences a teammate can act on.
- targetExcerpt: copied verbatim from the content, character for character.
- confidence: 0 to 1.`;

export function buildConflictPrompt(doc: SourceDoc, decisions: Decision[]): { system: string; user: string } {
  const list = decisions
    .map((d) => `[${d.id}] ${d.statement}${d.rationale ? ` (why: ${d.rationale})` : ''}`)
    .join('\n');
  const user = `Decisions:\n${list}\n\nContent title: ${doc.title}\nContent:\n${truncate(doc.text)}`;
  return { system: SYSTEM_PROMPT, user };
}

function stripFence(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : raw).trim();
}

export function parseConflictVerdicts(raw: string, sourceText: string, allowedIds: string[]): Verdict[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFence(raw));
  } catch {
    return [];
  }
  const list = (parsed as { verdicts?: unknown } | null)?.verdicts;
  if (!Array.isArray(list)) return [];
  const allowed = new Set(allowedIds);
  const result: Verdict[] = [];
  for (const candidate of list) {
    const item = verdictSchema.safeParse(candidate);
    if (!item.success) continue;
    const v = item.data;
    if (v.kind === 'none') continue;
    if (!allowed.has(v.decisionId)) continue;
    if (v.confidence < MIN_CONFLICT_CONFIDENCE) continue;
    if (!excerptInSource(v.targetExcerpt, sourceText)) continue;
    result.push(v);
  }
  return result;
}
