export const MIN_EXTRACTION_CONFIDENCE = 0.7;
export const MIN_CONFLICT_CONFIDENCE = 0.8;
export const PREFILTER_TOP_N = 8;
export const DUPLICATE_THRESHOLD = 0.8;
export const MAX_SOURCE_CHARS = 12000;
export const DEFAULT_DAILY_LLM_QUOTA = 200;
export const MAX_SCAN_DOCS = 50;
export const PERMISSION_CACHE_MS = 300_000;

/** Forge LLM model ids; filled in from the @forge/llm docs once Forge LLM is enabled (Task 1, step 4). */
export const MODELS: { small: string; large: string } = {
  small: 'TODO_SET_FROM_FORGE_LLM_DOCS',
  large: 'TODO_SET_FROM_FORGE_LLM_DOCS',
};
