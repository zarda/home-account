import { Injectable } from '@angular/core';
import type OpenAI from 'openai';
import { DEFAULT_OPENROUTER_MODEL, acceptsSampling } from '../config/ai-models';
import { CloudLLMProviderBase, ProviderResponse } from './cloud-llm-provider.base';
import { PromptId, RenderedPrompt } from '../prompts';
import { AIRequestOptions, ProviderCapabilities } from './llm-provider.interface';

/** Where OpenRouter answers the OpenAI request shape. */
export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';

type ChatMessage = OpenAI.Chat.Completions.ChatCompletionMessageParam;
type ChatContentPart = OpenAI.Chat.Completions.ChatCompletionContentPart;
type ChatCompletion = OpenAI.Chat.Completions.ChatCompletion;

/**
 * The cloud provider that reaches many vendors' models behind one key.
 *
 * OpenRouter speaks the OpenAI request shape, so this transport is written on
 * the openai package with OpenRouter's address, and on Chat Completions, the
 * surface every model it lists is served through. No header names the app:
 * OpenRouter's attribution headers are optional and none is sent. ADR 0208.
 */
@Injectable({ providedIn: 'root' })
export class OpenRouterService extends CloudLLMProviderBase {
  protected readonly providerLabel = 'OpenRouter';

  private client: OpenAI | null = null;
  private currentApiKey: string | null = null;

  /** One selectable model serves text and images alike, as for OpenAI. */
  private model = DEFAULT_OPENROUTER_MODEL;

  constructor() {
    super();
  }

  private async initialize(apiKey: string, arm: number): Promise<void> {
    if (!apiKey || apiKey.trim() === '') {
      console.warn('OpenRouter API key not provided');
      this.client = null;
      this.currentApiKey = null;
      this.available.set(false);
      return;
    }

    if (apiKey === this.currentApiKey && this.client) {
      return;
    }

    try {
      const { default: OpenAI } = await this.loadSdk();
      if (!this.isLatestArm(arm)) return;
      this.client = new OpenAI({
        apiKey: apiKey,
        baseURL: OPENROUTER_BASE_URL,
        dangerouslyAllowBrowser: true,
      });
      this.currentApiKey = apiKey;
      this.available.set(true);
    } catch (error) {
      if (!this.isLatestArm(arm)) return;
      console.error('Failed to initialize OpenRouter:', error);
      this.client = null;
      this.currentApiKey = null;
      this.available.set(false);
    }
  }

  /** Seam for the on-demand SDK import so the load step can be substituted. */
  protected loadSdk(): Promise<typeof import('openai')> {
    return import('openai');
  }

  /** Reinitialize OpenRouter with a new API key, or tear it down with none. */
  reinitialize(apiKey?: string): Promise<void> {
    const arm = this.supersedeArms();
    if (apiKey) {
      return this.initialize(apiKey, arm);
    }
    this.client = null;
    this.currentApiKey = null;
    this.available.set(false);
    return Promise.resolve();
  }

  /** Switch the OpenRouter model used for all requests. */
  setModel(modelId: string): void {
    if (modelId && modelId !== this.model) {
      this.model = modelId;
    }
  }

  /** Check if OpenRouter is available */
  isAvailable(): boolean {
    return this.client !== null;
  }

  /** Every model in the OpenRouter list takes images; the list admits no other. */
  override get capabilities(): ProviderCapabilities {
    return { vision: true };
  }

  /**
   * Vision transport: the prompt text, then every image, in one user message.
   * Text first is the OpenAI ordering this request shape was written for.
   */
  protected async sendVision(
    promptId: PromptId,
    rendered: RenderedPrompt,
    imagesBase64: string[],
    options?: AIRequestOptions
  ): Promise<ProviderResponse> {
    this.assertTextTransport();

    const content: ChatContentPart[] = [{ type: 'text', text: rendered.user }];
    for (const imageBase64 of imagesBase64) {
      content.push({ type: 'image_url', image_url: { url: this.imageUrl(imageBase64) } });
    }

    const response = await this.client!.chat.completions.create({
      model: this.model,
      messages: [...this.systemMessage(rendered), { role: 'user', content }],
      max_tokens: rendered.maxOutputTokens,
      ...this.samplingParams(rendered),
    }, this.requestOptions(options));

    return this.answerOf(response);
  }

  /** A data URL; anything not declared image/* is declared a JPEG. */
  private imageUrl(imageBase64: string): string {
    if (!imageBase64.startsWith('data:')) return `data:image/jpeg;base64,${imageBase64}`;
    if (imageBase64.startsWith('data:image/')) return imageBase64;
    return `data:image/jpeg;base64,${imageBase64.replace(/^data:[^;,]+;base64,/, '')}`;
  }

  /** One client serves text and images alike, so it is the same check. */
  protected assertVisionTransport(): void {
    this.assertTextTransport();
  }

  protected assertTextTransport(): void {
    if (!this.client) {
      throw new Error('OpenRouter client not available');
    }
  }

  /** Text transport: one chat completion, and the text it carries back. */
  protected async sendText(
    promptId: PromptId,
    rendered: RenderedPrompt
  ): Promise<ProviderResponse> {
    this.assertTextTransport();

    const response = await this.client!.chat.completions.create({
      model: this.model,
      messages: [...this.systemMessage(rendered), { role: 'user', content: rendered.user }],
      max_tokens: rendered.maxOutputTokens,
      ...this.samplingParams(rendered),
    });

    return this.answerOf(response);
  }

  /** Chat Completions has a system role, so a prompt's system text travels as its own message. */
  private systemMessage(rendered: RenderedPrompt): ChatMessage[] {
    return rendered.system ? [{ role: 'system', content: rendered.system }] : [];
  }

  /**
   * The prompt's temperature, for a model whose record lists the parameter.
   * An id the catalog does not carry answers false, so a stored preference
   * the list has since dropped goes out without one. ADR 0043.
   */
  private samplingParams(rendered: RenderedPrompt): { temperature?: number } {
    return acceptsSampling(this.model) ? { temperature: rendered.temperature } : {};
  }

  /**
   * The text of the first choice, and whether it stopped at the token ceiling.
   *
   * OpenRouter can answer 200 with an error object in place of choices when
   * the vendor behind the model failed. That is thrown in the shape the SDK
   * gives a failed status, the code then the message, so the error reader
   * sorts it as it would the same failure arriving as a status.
   */
  private answerOf(response: ChatCompletion): ProviderResponse {
    const choice = response.choices?.[0];
    if (!choice) {
      const error = (response as { error?: { code?: number | string; message?: string } }).error;
      if (error) {
        throw new Error(`${error.code ?? ''} ${error.message ?? 'OpenRouter returned an error'}`.trim());
      }
      return { text: '', truncated: false };
    }
    return {
      text: choice.message?.content ?? '',
      truncated: choice.finish_reason === 'length',
    };
  }
}
