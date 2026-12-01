import { LLM_PROVIDERS, LLM_PROVIDER_NAMES } from './llm-providers';

describe('LLM_PROVIDERS', () => {
  it('names each provider once', () => {
    expect(new Set(LLM_PROVIDERS).size).toBe(LLM_PROVIDERS.length);
  });

  it('opens with Gemini, the provider every feature prefers by default and the first to fall back to', () => {
    expect(LLM_PROVIDERS[0]).toBe('gemini');
  });

  it('keeps OpenAI ahead of Claude in the fallback order', () => {
    expect(LLM_PROVIDERS.indexOf('openai')).toBeLessThan(LLM_PROVIDERS.indexOf('claude'));
  });

  it('has a short brand name for every provider and for nothing else', () => {
    expect(Object.keys(LLM_PROVIDER_NAMES).sort()).toEqual([...LLM_PROVIDERS].sort());
    for (const provider of LLM_PROVIDERS) {
      expect(LLM_PROVIDER_NAMES[provider].trim()).withContext(provider).not.toBe('');
    }
  });
});
