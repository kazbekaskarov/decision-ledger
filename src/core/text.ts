import { MAX_SOURCE_CHARS } from '../config';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'are', 'but', 'not', 'you', 'all', 'any', 'can', 'had', 'her', 'was', 'one',
  'our', 'out', 'has', 'have', 'his', 'how', 'its', 'may', 'new', 'now', 'see', 'who', 'did', 'yes',
  'use', 'with', 'this', 'that', 'from', 'they', 'will', 'would', 'there', 'their', 'what', 'about',
  'which', 'when', 'were', 'been', 'into', 'than', 'then', 'them', 'these', 'some', 'should', 'could',
  'also', 'just', 'only', 'over', 'such', 'very', 'more', 'most', 'other', 'because', 'while', 'where',
]);

export function normalize(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

export function truncate(text: string, max: number = MAX_SOURCE_CHARS): string {
  return text.length <= max ? text : text.slice(0, max);
}

export function excerptInSource(excerpt: string, source: string): boolean {
  const needle = normalize(excerpt).toLowerCase();
  if (!needle) return false;
  return normalize(source).toLowerCase().includes(needle);
}

export function tokenize(text: string): Set<string> {
  const words = text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.filter((w) => w.length >= 3 && !STOPWORDS.has(w)));
}
