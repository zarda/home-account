import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { CategoryService } from '../category.service';
import { CurrencyService } from '../currency.service';
import { TranslationService } from '../translation.service';
import { GeminiService } from '../gemini.service';
import { environment } from '../../../../environments/environment';
import { silenceFirebaseWarnings } from './silence-firebase-warnings';
import { stripProviderKeys } from './provider-keys';

silenceFirebaseWarnings();
stripProviderKeys();

describe('provider keys (emulator smoke test)', () => {
  it('deletes geminiApiKey from the build-time environment', () => {
    expect('geminiApiKey' in environment).toBeFalse();
  });

  it('constructs a real GeminiService that logs nothing and reports no provider', async () => {
    const categoryService = jasmine.createSpyObj<CategoryService>('CategoryService', ['categories']);
    categoryService.categories.and.returnValue([]);
    const currencyService = jasmine.createSpyObj<CurrencyService>('CurrencyService', ['convert', 'formatAmount']);
    currencyService.convert.and.callFake((amount: number) => amount);
    currencyService.formatAmount.and.callFake((amount: number) => amount.toFixed(2));
    const translationService = jasmine.createSpyObj<TranslationService>('TranslationService', ['t', 'currentLocale']);
    translationService.t.and.callFake((key: string) => key);
    translationService.currentLocale.and.returnValue('en');

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: CategoryService, useValue: categoryService },
        { provide: CurrencyService, useValue: currencyService },
        { provide: TranslationService, useValue: translationService },
      ],
    });

    const logSpy = spyOn(console, 'log');
    const gemini = TestBed.inject(GeminiService);

    await new Promise(resolve => setTimeout(resolve, 0));

    expect(logSpy)
      .withContext('the provider narrates nothing at all, read once its unawaited initializeGemini() has had a turn')
      .not.toHaveBeenCalled();
    expect(gemini.isAvailable())
      .withContext(
        'no client built from any key: the proof that counts, since no-console keeps console.log out of the provider whether its path ran or not'
      )
      .toBeFalse();
    expect(gemini.isAvailableSignal()).toBeFalse();
  });
});
