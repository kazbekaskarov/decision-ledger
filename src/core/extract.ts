import { z } from 'zod';
import { MIN_EXTRACTION_CONFIDENCE } from '../config';
import { excerptInSource, truncate, clipTitle } from './text';
import type { SourceDoc } from './types';

export interface ExtractedDecision {
  title: string;
  statement: string;
  rationale: string | null;
  excerpt: string;
  tags: string[];
  confidence: number;
}

const itemSchema = z.object({
  title: z.string().min(1).max(200),
  statement: z.string().min(1),
  rationale: z.string().nullable().optional(),
  excerpt: z.string().min(1),
  tags: z.array(z.string()).optional(),
  confidence: z.number().min(0).max(1),
});

const SYSTEM_PROMPT = `You extract team decisions from Atlassian Jira and Confluence content.
A decision is an explicit, settled choice the team has made ("we decided", "we will", "we will not", "agreed").
Ignore proposals, open questions, brainstorming, and tentative language ("maybe", "let's try", "should we").
A decision constrains future work beyond the current ticket: a technology, architecture, API, policy or process choice.
The work a ticket itself describes is not a decision: its plan, steps, tasks, acceptance criteria or "we will implement X" for this ticket.
Lines starting with "Plan:", "Steps:", "TODO:" or "Acceptance criteria:" are work, not decisions, unless they explicitly state a settled team-wide choice.
Return ONLY JSON of the form {"decisions":[{"title":string,"statement":string,"rationale":string|null,"excerpt":string,"tags":string[],"confidence":number}]}.
- title: at most 80 characters.
- statement: the decision in one clear sentence.
- rationale: why it was decided, or null if not stated.
- excerpt: copied verbatim from the content, character for character, proving the decision.
- tags: at most 5 short lowercase topic words.
- confidence: 0 to 1, how sure you are that this is a settled decision.
If there are no decisions, return {"decisions":[]}.`;

/** Issue summaries and descriptions say what to build; a decision there has to be stated as one. */
const ISSUE_NOTE =
  'this is a Jira issue summary and description, which describes work to be done. ' +
  'Extract a decision only where the text explicitly states one ("Decision:", "we decided", "agreed"); ' +
  'the work the issue proposes or plans is not a decision.';

export function buildExtractionPrompt(doc: SourceDoc): { system: string; user: string } {
  const note = doc.type === 'jira_issue' ? `\nNote: ${ISSUE_NOTE}` : '';
  const user = `Title: ${doc.title}\nSource: ${doc.type} ${doc.id}${note}\n\nContent:\n${truncate(doc.text)}`;
  return { system: SYSTEM_PROMPT, user };
}

function stripFence(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : raw).trim();
}

export function parseExtraction(raw: string, sourceText: string): ExtractedDecision[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripFence(raw));
  } catch {
    return [];
  }
  const list = (parsed as { decisions?: unknown } | null)?.decisions;
  if (!Array.isArray(list)) return [];

  const result: ExtractedDecision[] = [];
  for (const candidate of list) {
    const item = itemSchema.safeParse(candidate);
    if (!item.success) continue;
    const d = item.data;
    if (d.confidence < MIN_EXTRACTION_CONFIDENCE) continue;
    if (!excerptInSource(d.excerpt, sourceText)) continue;
    result.push({
      title: clipTitle(d.title),
      statement: d.statement,
      rationale: d.rationale ?? null,
      excerpt: d.excerpt,
      tags: (d.tags ?? []).slice(0, 5).map((t) => t.toLowerCase()),
      confidence: d.confidence,
    });
  }
  return result;
}
