import { chat, list } from '@forge/llm';
import { MODELS } from '../config';
import type { LlmClient, LlmRequest } from '../core/ports';

type ModelClass = 'haiku' | 'sonnet' | 'opus';

let modelCache: Promise<Map<ModelClass, string>> | null = null;

/** Picks the first active model of each class from the Forge LLM catalogue, once per function instance. */
function resolveModels(): Promise<Map<ModelClass, string>> {
  if (!modelCache) {
    modelCache = list()
      .then((response) => {
        const byClass = new Map<ModelClass, string>();
        for (const m of response.models) {
          if (m.status === 'active' && !byClass.has(m.class)) byClass.set(m.class, m.model);
        }
        return byClass;
      })
      .catch((error: unknown) => {
        modelCache = null;
        throw error;
      });
  }
  return modelCache;
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part?.text === 'string' ? part.text : '')).join('');
  }
  return '';
}

export function createForgeLlm(): LlmClient {
  return {
    async complete(req: LlmRequest): Promise<string> {
      const models = await resolveModels();
      const wanted = MODELS[req.model] as ModelClass;
      const model = models.get(wanted) ?? models.get('sonnet') ?? models.get('haiku');
      if (!model) throw new Error('No active Forge LLM model available');
      const response = await chat({
        model,
        messages: [
          { role: 'system', content: [{ type: 'text', text: req.system }] },
          { role: 'user', content: [{ type: 'text', text: req.user }] },
        ],
        temperature: 0,
        max_completion_tokens: req.maxTokens,
      });
      return textOf(response.choices[0]?.message?.content);
    },
  };
}
