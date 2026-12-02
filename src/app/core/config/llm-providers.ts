/**
 * The cloud AI providers, named once, in the order a feature falls back
 * through them when its preferred provider is not set up.
 *
 * Everything that has to treat the providers alike reads this list: the
 * stored keys, the bring-up and the reset, the availability counts and the
 * fallback. A provider added here is therefore armed, torn down on sign-out
 * and counted without a second edit, and the compiler asks for its entry in
 * every record keyed by LLMProvider.
 */
export const LLM_PROVIDERS = ['gemini', 'openai', 'claude', 'openrouter'] as const;

export type LLMProvider = (typeof LLM_PROVIDERS)[number];

/**
 * Each provider's short brand name, as a chip or a field label shows it.
 * Brand names are not translated.
 */
export const LLM_PROVIDER_NAMES: Record<LLMProvider, string> = {
  gemini: 'Gemini',
  openai: 'OpenAI',
  claude: 'Claude',
  openrouter: 'OpenRouter',
};
