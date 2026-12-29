import { TestBed } from '@angular/core/testing';
import { AIStrategyService } from '../ai-strategy.service';
import { CloudLLMProviderService } from '../cloud-llm-provider.service';
import { NlSearchService } from '../nl-search.service';
import { OpenAIService } from '../openai.service';
import { ProviderKeyService } from '../provider-key.service';
import { consoleLines, quietConsole } from './console-quiet';
import { EmulatorPage, bringEmulatorPageOnline, keepRatesCached, leaveEmulatorPage, waitOnPage } from './emulator-page';
import { keepTheThemeWhereFound } from './painted-contrast';
import { stripProviderKeys } from './provider-keys';
import { STAND_IN_KEY, holdKeyRead, provideProviderStandIn, storeStandInKey } from './provider-stand-in';
import { silenceFirebaseWarnings } from './silence-firebase-warnings';

silenceFirebaseWarnings();
stripProviderKeys();

describe('the provider stand-in (emulator smoke test)', () => {
  keepTheThemeWhereFound();
  keepRatesCached();

  /** A receipt's read, as the receipt prompt asks for it. */
  const RECEIPT = {
    merchant: 'Stand-in Bakery',
    amount: 12.5,
    currency: 'USD',
    date: '2026-12-01',
    type: 'expense',
    receiptCount: 1
  };

  let page: EmulatorPage | undefined;

  afterEach(async () => {
    const left = page;
    page = undefined;
    await leaveEmulatorPage(left, undefined);
  }, 20000);

  it(
    'answers Smart Search with the filters a case staged, through the real key read, bring-up, prompt and parser',
    async () => {
      const { providers, standIn } = provideProviderStandIn({
        searchQuery: { kind: 'filter', filters: { type: 'expense', minAmount: 5, searchQuery: 'coffee' } }
      });
      page = await bringEmulatorPageOnline('stand-in-search', providers);
      await storeStandInKey(page.firestore, page.uid);

      expect(await TestBed.inject(AIStrategyService).cloudProvidersReady()).withContext('the bring-up, online').toBeTrue();
      expect(TestBed.inject(ProviderKeyService).keys()).withContext('the keys the account stores').toEqual({ openai: STAND_IN_KEY });
      expect(TestBed.inject(CloudLLMProviderService).availableProviders())
        .withContext('the providers that came up: the stand-in alone')
        .toEqual(['openai']);

      const result = await TestBed.inject(NlSearchService).search('coffee over 5');

      expect(result).toEqual({ kind: 'filter', filters: { type: 'expense', minAmount: 5, searchQuery: 'coffee' } });
      const sent = standIn.sentFor('searchQuery');
      expect(sent.length).withContext('search prompts sent').toBe(1);
      expect(sent[0].rendered.user).withContext("the prompt's words, the reader's query among them").toContain('coffee over 5');
      expect(sent[0].images).toEqual([]);
    },
    60000
  );

  it(
    "answers a receipt scan with the read a case staged, as the cloud's, the photo sent with the prompt",
    async () => {
      const { providers, standIn } = provideProviderStandIn({ receiptParse: RECEIPT });
      page = await bringEmulatorPageOnline('stand-in-scan', providers);
      await storeStandInKey(page.firestore, page.uid);
      const strategy = TestBed.inject(AIStrategyService);
      expect(await strategy.cloudProvidersReady()).withContext('the bring-up, online').toBeTrue();

      const photo = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'receipt.jpg', { type: 'image/jpeg' });
      const read = await strategy.processReceipt(photo);

      expect(read.source).toBe('cloud');
      expect(read.diagnostics?.provider).withContext('the provider the read is put down to').toBe('openai');
      expect(read.transactions.map(row => [row.description, row.amount, row.currency, row.type]))
        .withContext('the row the scan gives the form')
        .toEqual([['Stand-in Bakery', 12.5, 'USD', 'expense']]);
      const sent = standIn.sentFor('receiptParse');
      expect(sent.length).withContext('receipt prompts sent').toBe(1);
      expect(sent[0].images.length).withContext('photos sent with it').toBe(1);
      expect(sent[0].images[0]).withContext('the photo, as a data URL').toMatch(/^data:image\/jpeg;base64,/);
    },
    60000
  );

  it(
    'stays down for an account that stores no key, and rejects by name a prompt no answer was staged for',
    async () => {
      const { providers, standIn } = provideProviderStandIn();
      page = await bringEmulatorPageOnline('stand-in-no-key', providers);
      const strategy = TestBed.inject(AIStrategyService);
      const facade = TestBed.inject(CloudLLMProviderService);

      expect(await strategy.cloudProvidersReady()).withContext('the bring-up, online').toBeTrue();
      expect(facade.availableProviders()).withContext('the providers up with no key stored').toEqual([]);
      expect(await TestBed.inject(NlSearchService).search('coffee'))
        .withContext('Smart Search with no provider: the keyword search')
        .toEqual({ kind: 'keywordFallback', filters: { searchQuery: 'coffee' }, reason: 'noProvider' });
      expect(standIn.sent).withContext('prompts sent with the stand-in down').toEqual([]);

      await facade.updateProviderApiKey('openai', STAND_IN_KEY);
      expect(facade.availableProviders()).withContext('the providers up once a key arrives').toEqual(['openai']);
      expect(TestBed.inject(OpenAIService).lastError()).toBeNull();
      await expectAsync(facade.translateText('おにぎり 150')).toBeRejectedWithError(
        'The provider stand-in has no answer for the prompt "translateNote"'
      );
      expect(standIn.sentFor('translateNote').length).withContext('the prompt, recorded all the same').toBe(1);
    },
    60000
  );

  it(
    'lists in unanswered the prompt a default answered over: a category suggestion nothing was staged for answers the fallback category, and a staged one leaves the list alone',
    async () => {
      const errors = quietConsole('error', ['[OpenAI]']);
      const { providers, standIn } = provideProviderStandIn({
        searchQuery: { kind: 'filter', filters: { searchQuery: 'coffee' } }
      });
      page = await bringEmulatorPageOnline('stand-in-unanswered', providers);
      await storeStandInKey(page.firestore, page.uid);
      expect(await TestBed.inject(AIStrategyService).cloudProvidersReady()).withContext('the bring-up, online').toBeTrue();
      const facade = TestBed.inject(CloudLLMProviderService);

      await TestBed.inject(NlSearchService).search('coffee');
      expect(standIn.sentFor('searchQuery').length).withContext('search prompts sent').toBe(1);
      expect(standIn.unanswered).withContext('unanswered prompts after a staged one').toEqual([]);

      expect(await facade.suggestCategory('Coffee', []))
        .withContext('the suggestion, with no answer staged: the default, and no rejection')
        .toBe('other_expense');
      expect(standIn.unanswered).withContext('unanswered prompts after the suggestion').toEqual(['categorySuggestion']);
      expect(consoleLines(errors, '[OpenAI]').length).withContext("the base's own line for the swallowed rejection").toBe(1);
    },
    60000
  );

  it(
    'rejects a scan whose signal was aborted while its answer was held back, the answer never handed to the app',
    async () => {
      const errors = quietConsole('error', ['[OpenAI]']);
      let release: (read: object) => void = () => undefined;
      const held = new Promise<object>(resolve => (release = resolve));
      const { providers, standIn } = provideProviderStandIn({ receiptParse: () => held });
      page = await bringEmulatorPageOnline('stand-in-abort', providers);
      await storeStandInKey(page.firestore, page.uid);
      expect(await TestBed.inject(AIStrategyService).cloudProvidersReady()).withContext('the bring-up, online').toBeTrue();
      const abort = new AbortController();

      let outcome: 'answered' | Error | undefined;
      const scan = TestBed.inject(CloudLLMProviderService)
        .parseReceipt('data:image/jpeg;base64,/9j/2Q==', { signal: abort.signal })
        .then(
          () => (outcome = 'answered'),
          (error: Error) => (outcome = error)
        );
      await waitOnPage('the receipt prompt sent', () => standIn.sentFor('receiptParse').length === 1);
      abort.abort();
      release(RECEIPT);
      await scan;

      expect((outcome as Error | undefined)?.name).withContext('what the scan ended with').toBe('AbortError');
      expect(consoleLines(errors, '[OpenAI]').length).withContext("the base's own line for the aborted scan").toBe(1);
    },
    60000
  );

  it(
    'holds the stored keys read open, the bring-up waiting on it with no provider up, until the case releases it',
    async () => {
      const { providers } = provideProviderStandIn();
      page = await bringEmulatorPageOnline('stand-in-held-key', providers);
      await storeStandInKey(page.firestore, page.uid);
      const held = holdKeyRead();
      const facade = TestBed.inject(CloudLLMProviderService);

      let answered: boolean | undefined;
      const ready = TestBed.inject(AIStrategyService).cloudProvidersReady().then(up => (answered = up));
      await waitOnPage('the key read asked for', () => held.asked() > 0);
      await new Promise(resolve => setTimeout(resolve, 300));

      expect(held.asked()).withContext('key reads made while the first is out').toBe(1);
      expect(answered).withContext('the readiness wait, while the key read is held').toBeUndefined();
      expect(facade.hasAnyCloudProvider()).withContext('a provider up, while the key read is held').toBeFalse();
      expect(TestBed.inject(ProviderKeyService).keys()).withContext('the keys known, while the read is held').toBeNull();

      held.release();

      expect(await ready).withContext('the readiness wait, once released').toBeTrue();
      expect(facade.availableProviders()).withContext('the providers up on the key the real read found').toEqual(['openai']);
    },
    60000
  );
});
