export interface BylineCounts {
  recorded: number;
  candidates: number;
  conflicts: number;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Byline label, most urgent first: "2 conflicts · 4 decisions · 1 to review". */
export function bylineTitle(c: BylineCounts): string {
  const parts = [
    c.conflicts > 0 ? plural(c.conflicts, 'conflict') : null,
    c.recorded > 0 ? plural(c.recorded, 'decision') : null,
    c.candidates > 0 ? `${c.candidates} to review` : null,
  ].filter((p): p is string => p !== null);
  return parts.length > 0 ? parts.join(' · ') : 'Decisions';
}
