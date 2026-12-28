/// <reference types="jasmine" />
import { Injectable, InjectionToken, Provider, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Firestore, doc, setDoc } from '@angular/fire/firestore';
import { PromptId, RenderedPrompt } from '../../prompts';
import { ProviderResponse } from '../cloud-llm-provider.base';
import { FirestoreService } from '../firestore.service';
import { AIRequestOptions } from '../llm-provider.interface';
import { OpenAIService } from '../openai.service';

/** The key a case stores for the stand-in. It names no vendor's key and is sent nowhere. */
export const STAND_IN_KEY = 'stand-in-key';

/** One prompt the app handed the stand-in. */
export interface SentPrompt {
  promptId: PromptId;
  rendered: RenderedPrompt;
  /** The images sent with it, as the app carries them; none for a text prompt. */
  images: string[];
}

/**
 * What the stand-in says to a prompt: the answer's text, an object it
 * writes as JSON, an Error it rejects with as a vendor's SDK would, or a
 * function of the prompt that gives one of those, at once or later, which is
 * how a case holds an answer back.
 */
export type StandInAnswer =
  | string
  | object
  | ((sent: SentPrompt) => string | object | Promise<string | object>);

/** The answers a case gave, and what the app sent: the case's handle on the stand-in. */
export class ProviderStandIn {
  /** Each prompt sent, in the order the app sent them. */
  readonly sent: SentPrompt[] = [];
  /**
   * The id of each prompt sent that the case had staged no answer for, in
   * the order they were sent. The category suggestion, the batch
   * categorization, the tag suggestion and the CSV mapping answer a default
   * when the provider rejects (`runOrDefault` in the shared base), so the
   * rejection below never reaches a case about one of them: such a case
   * expects this list empty.
   */
  readonly unanswered: PromptId[] = [];
  private readonly answers = new Map<PromptId, StandInAnswer>();

  /** Sets what `promptId` is answered with from here on. */
  answer(promptId: PromptId, answer: StandInAnswer): this {
    this.answers.set(promptId, answer);
    return this;
  }

  /** The prompts sent under `promptId`. */
  sentFor(promptId: PromptId): SentPrompt[] {
    return this.sent.filter(sent => sent.promptId === promptId);
  }

  /**
   * Records the prompt and answers it. A prompt the case gave no answer for
   * is recorded in `unanswered` and rejects by name, so a page that asks for
   * more than the case staged says what it asked for wherever the app lets
   * the rejection through, and `unanswered` says it where the app does not.
   */
  async respond(sent: SentPrompt): Promise<ProviderResponse> {
    this.sent.push(sent);
    const staged = this.answers.get(sent.promptId);
    if (staged === undefined) {
      this.unanswered.push(sent.promptId);
      throw new Error(`The provider stand-in has no answer for the prompt "${sent.promptId}"`);
    }
    const answer = typeof staged === 'function' ? await staged(sent) : staged;
    if (answer instanceof Error) throw answer;
    return { text: typeof answer === 'string' ? answer : JSON.stringify(answer), truncated: false };
  }
}

const STAND_IN = new InjectionToken<ProviderStandIn>('the provider stand-in');

/**
 * OpenAIService with nothing behind it but the case's answers. Everything
 * above the transport is the app's own: the façade arms it on the key the
 * account stores and tears it down without one, the shared base renders each
 * prompt and reads each answer, and the strategy picks it as the one
 * provider that came up. The vendor's SDK is never loaded: the client is an
 * object whose one call throws, and neither send reaches it. The vision
 * send, the one the app hands a signal, reads it before it asks and again
 * once the answer is in, as a vendor's client does, so an answer a case
 * held back past the abort is never handed to the app; the text send is
 * given no signal by the shared base.
 */
@Injectable()
class StandInOpenAIService extends OpenAIService {
  private readonly standIn = inject(STAND_IN);

  protected override loadSdk(): Promise<typeof import('openai')> {
    class NoVendor {
      readonly responses = {
        create: (): never => {
          throw new Error('The provider stand-in sends nothing to a vendor');
        },
      };
    }
    return Promise.resolve({ default: NoVendor } as unknown as typeof import('openai'));
  }

  protected override sendText(promptId: PromptId, rendered: RenderedPrompt): Promise<ProviderResponse> {
    this.assertTextTransport();
    return this.standIn.respond({ promptId, rendered, images: [] });
  }

  protected override async sendVision(
    promptId: PromptId,
    rendered: RenderedPrompt,
    imagesBase64: string[],
    options?: AIRequestOptions
  ): Promise<ProviderResponse> {
    this.assertVisionTransport();
    options?.signal?.throwIfAborted();
    const answered = await this.standIn.respond({ promptId, rendered, images: imagesBase64 });
    options?.signal?.throwIfAborted();
    return answered;
  }
}

/**
 * A provider that answers, for a spec or an emulator smoke case: the
 * providers to lay into the TestBed (`bringEmulatorPageOnline`'s second
 * argument takes them) and the handle the case stages answers on and reads
 * the sent prompts from. `answers` are staged before the page asks. The
 * stand-in comes up only for an account that stores a key for OpenAI, as
 * the real one does: `storeStandInKey` writes one on the emulator.
 */
export function provideProviderStandIn(
  answers: Partial<Record<PromptId, StandInAnswer>> = {}
): { providers: Provider[]; standIn: ProviderStandIn } {
  const standIn = new ProviderStandIn();
  for (const [promptId, answer] of Object.entries(answers)) {
    standIn.answer(promptId as PromptId, answer as StandInAnswer);
  }
  return {
    standIn,
    providers: [
      { provide: STAND_IN, useValue: standIn },
      { provide: OpenAIService, useClass: StandInOpenAIService },
    ],
  };
}

/**
 * Stores the stand-in's key as the account's OpenAI key, where
 * ProviderKeyService reads it, with the raw SDK and before the page opens.
 */
export async function storeStandInKey(firestore: Firestore, uid: string): Promise<void> {
  await setDoc(doc(firestore, `users/${uid}/secrets/providers`), { openai: STAND_IN_KEY });
}

/** A key read held open: how many times the app asked, and what lets the answers go. */
export interface HeldKeyRead {
  /** The reads of the stored keys the app has made so far, held or not. */
  asked(): number;
  /** Lets every held read go on to the real read, and every later one straight through. */
  release(): void;
}

/**
 * Stands in front of the stored keys' read, `users/{uid}/secrets/providers`
 * through the TestBed's FirestoreService, and holds each one open until
 * `release`, when it goes on to the real read and answers what that finds.
 * Every other document is read as before. For a page whose look depends on
 * a key read still out, which the emulator answers too fast to see. Called
 * after the TestBed is set up and before the page asks.
 */
export function holdKeyRead(): HeldKeyRead {
  const reads = TestBed.inject(FirestoreService);
  const read = reads.getDocument.bind(reads);
  let asked = 0;
  let open: () => void = () => undefined;
  const released = new Promise<void>(resolve => (open = resolve));
  spyOn(reads, 'getDocument').and.callFake(<T>(path: string): Promise<T | null> => {
    if (!/^users\/[^/]+\/secrets\/providers$/.test(path)) return read<T>(path);
    asked++;
    return released.then(() => read<T>(path));
  });
  return { asked: () => asked, release: () => open() };
}
