import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { By } from '@angular/platform-browser';
import { MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatTooltip } from '@angular/material/tooltip';
import { FocusMonitor } from '@angular/cdk/a11y';

import { CategorySuggestionComponent } from './category-suggestion.component';
import { CATEGORY_FALLBACK_COLOR, Category, CategorySource } from '../../../../models';
import { catalogTranslator } from '../../../../core/services/testing';
import { EffectiveTheme, ThemeService } from '../../../../core/services/theme.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { LocaleFormatService } from '../../../../core/services/locale-format.service';
import {
  AUDIT_SCHEMES,
  GLYPH_PROBE_COLOURS,
  channels,
  paintedBackground,
  paintedColor,
  ratio,
  settleAnimations,
  tokenValue,
  withScheme,
  withTheme,
  provideNoMotion,
  accessibleDescription,
  accessibleName,
  pressKey,
} from '../../../../core/services/testing';
import { CategorySurface, Rgb, categoryGlyphColor } from '../../../../core/utils/color-contrast.utils';

const mockCategories: Category[] = [
  {
    id: 'food',
    name: 'Food & Dining',
    icon: 'restaurant',
    color: '#FF5722',
    type: 'expense',
    isActive: true,
    isDefault: true,
    userId: 'user1',
    order: 0
  },
  {
    id: 'transport',
    name: 'Transportation',
    icon: 'directions_car',
    color: '#2196F3',
    type: 'expense',
    isActive: true,
    isDefault: true,
    userId: 'user1',
    order: 1
  },
  {
    id: 'salary',
    name: 'Salary',
    icon: 'payments',
    color: '#4CAF50',
    type: 'income',
    isActive: true,
    isDefault: true,
    userId: 'user1',
    order: 2
  },
  {
    id: 'inactive',
    name: 'Inactive Category',
    icon: 'block',
    color: '#9E9E9E',
    type: 'expense',
    isActive: false,
    isDefault: false,
    userId: 'user1',
    order: 3
  },
  {
    id: 'subcategory',
    name: 'Sub Category',
    icon: 'subdirectory_arrow_right',
    color: '#9E9E9E',
    type: 'expense',
    isActive: true,
    isDefault: false,
    parentId: 'food',
    userId: 'user1',
    order: 4
  }
];

/**
 * How each catalog names the categorizer behind a sentence, how it quotes the
 * number the categorizer gave, and the words that would claim a confidence on
 * its behalf. One rule in every locale: a claim word may stand only in a
 * quote, as the measure of that number ("72% sure", "confidence was 72%",
 * 確信度72%, 信心 72%). Anywhere else it vouches for the answer: "the AI is
 * sure", 確信しています, 很有信心, or a band label such as "High confidence",
 * 信頼度：高 and 信心度高. "Make sure", 確認, 確かめて and 請確定 ask the reader to
 * check, and claim nothing.
 */
const CATEGORIZER_WORDS = {
  en: {
    source: /\bthe AI\b/i,
    quote: /\b\d+ ?% (?:sure|certain|confident|confidence|certainty)\b|(?<!(?:high|medium|low) )\b(?:confidence|certainty) (?:was |is |of |at )?(?:only )?\d+ ?%/gi,
    claim: /confiden|(?<!make )\bsure\b|\bcertain/i,
  },
  ja: {
    source: /AI/,
    quote: /(?:確信度|信頼度|自信度)(?:は|：|:)?\s*\d+\s*[%％]|\d+\s*[%％]\s*の?(?:確信度?|信頼度|自信)/g,
    claim: /自信|確信|信頼|確実|間違いな/,
  },
  tc: {
    source: /AI/,
    quote: /(?:信心|把握)度?(?:僅有|只有|僅|為|是|：|:)?\s*\d+\s*[%％]|\d+\s*[%％]\s*的?(?:信心|把握)度?/g,
    claim: /信心|把握|確信|肯定|(?:很|十分|非常|相當|完全)確定/,
  },
} as const;

/** The sentence with each quote of the categorizer's own number taken out, by its locale's rule. */
function unquoted(locale: keyof typeof CATEGORIZER_WORDS, sentence: string): string {
  return sentence.replace(CATEGORIZER_WORDS[locale].quote, '');
}

/**
 * Sentences that would bring #554's claim back in other words, and sentences
 * that only quote the categorizer's number, in each locale. The first claim
 * in each is the high band sentence #554 replaced.
 */
const CLAIMS_AND_QUOTES: Record<keyof typeof CATEGORIZER_WORDS, { claims: string[]; quotes: string[] }> = {
  en: {
    claims: [
      'High confidence (72%) — the AI is confident about this category',
      'The AI is sure this is the right category (72%)',
      'The AI is certain of this category',
      'High confidence 72%',
    ],
    quotes: [
      'The AI\'s confidence was 72%',
      'Suggested by the AI, which was 72% confident — make sure it fits',
    ],
  },
  ja: {
    claims: [
      '信頼度：高（72%）— AIはこのカテゴリに自信があります',
      'AIはこのカテゴリを確信しています（72%）',
    ],
    quotes: [
      'AIの確信度は72%でした',
      'AIはこのカテゴリに72%の自信がありました — 合っているか確かめてください',
    ],
  },
  tc: {
    claims: [
      '信心度高（72%）— AI 對此類別很有把握',
      'AI 對此類別很有信心（72%）',
      'AI 很確定是這個類別（72%）',
    ],
    quotes: [
      'AI 對此類別有 72% 的信心',
      'AI 的把握度為 72% — 請確定是否合適',
    ],
  },
};

/**
 * How each catalog says the AI's number was only so much, and how it asks the
 * reader to check a category: the words its low band and its other review
 * sentences already use. The medium and low bands say both, so a weak number
 * reads as weak in every language, and a low one asks the reader to check the
 * category the chip still shows, never to pick one as if none were there.
 */
const BAND_WORDS: Record<keyof typeof CATEGORIZER_WORDS, { only: RegExp; check: RegExp }> = {
  en: { only: /\bonly \d+ ?%/, check: /\bcheck\b/i },
  ja: { only: /\d+\s*[%％]にとどま/, check: /確認/ },
  tc: { only: /僅有\s*\d+\s*[%％]/, check: /確認/ },
};

describe('CategorySuggestionComponent', () => {
  let component: CategorySuggestionComponent;
  let fixture: ComponentFixture<CategorySuggestionComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CategorySuggestionComponent],
      providers: [provideNoMotion()],
      schemas: [NO_ERRORS_SCHEMA]
    })
      .overrideComponent(CategorySuggestionComponent, {
        set: { template: '<div></div>' }
      })
      .compileComponents();

    fixture = TestBed.createComponent(CategorySuggestionComponent);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    fixture.detectChanges();
    expect(component).toBeTruthy();
  });

  describe('sortedCategories', () => {
    it('should filter out inactive categories', () => {
      fixture.componentRef.setInput('categories', mockCategories);
      fixture.detectChanges();

      const sorted = component.sortedCategories();
      expect(sorted.find(c => c.id === 'inactive')).toBeUndefined();
    });

    it('should filter out subcategories', () => {
      fixture.componentRef.setInput('categories', mockCategories);
      fixture.detectChanges();

      const sorted = component.sortedCategories();
      expect(sorted.find(c => c.id === 'subcategory')).toBeUndefined();
    });

    it('should sort categories by name', () => {
      fixture.componentRef.setInput('categories', mockCategories);
      fixture.detectChanges();

      const sorted = component.sortedCategories();
      expect(sorted.length).toBe(3);
      expect(sorted[0].name).toBe('Food & Dining');
      expect(sorted[1].name).toBe('Salary');
      expect(sorted[2].name).toBe('Transportation');
    });

    it('orders the names with the account\'s collator, not the device\'s', () => {
      spyOn(TestBed.inject(LocaleFormatService), 'compare').and.callFake((a, b) => (a < b ? 1 : a > b ? -1 : 0));
      fixture.componentRef.setInput('categories', mockCategories);
      fixture.detectChanges();

      expect(component.sortedCategories().map(c => c.name)).toEqual(['Transportation', 'Salary', 'Food & Dining']);
    });
  });

  describe('the row\'s side', () => {
    const sides: Category[] = [
      ...mockCategories,
      {
        id: 'shared',
        name: 'Shared',
        icon: 'swap_horiz',
        color: '#607D8B',
        type: 'both',
        isActive: true,
        isDefault: false,
        userId: 'user1',
        order: 5
      }
    ];
    const offered = () => component.sortedCategories().map(c => c.id);

    beforeEach(() => {
      fixture.componentRef.setInput('categories', sides);
      fixture.componentRef.setInput('suggestedCategoryId', 'food');
    });

    it('offers only the categories that fit an income row, and those that fit both', () => {
      fixture.componentRef.setInput('rowType', 'income');
      TestBed.tick();

      expect(offered()).toEqual(['salary', 'shared']);
    });

    it('offers only the categories that fit an expense row', () => {
      fixture.componentRef.setInput('rowType', 'expense');
      TestBed.tick();

      expect(offered()).toEqual(['food', 'shared', 'transport']);
    });

    it('offers every side when the row\'s type is not given', () => {
      TestBed.tick();

      expect(offered()).toEqual(['food', 'salary', 'shared', 'transport']);
    });

    it('still names a held category that does not fit, rather than calling it Unknown', () => {
      fixture.componentRef.setInput('rowType', 'income');
      TestBed.tick();

      expect(component.categoryName()).toBe('Food & Dining');
      expect(component.categoryIcon()).toBe('restaurant');
      expect(component.categoryColor()).toBe('#FF5722');
    });
  });

  describe('categoryName', () => {
    it('should return category name when found', () => {
      fixture.componentRef.setInput('categories', mockCategories);
      fixture.componentRef.setInput('suggestedCategoryId', 'food');
      fixture.detectChanges();

      expect(component.categoryName()).toBe('Food & Dining');
    });

    it('names a category the catalog lacks in the reader\'s language', () => {
      spyOn(TestBed.inject(TranslationService), 't').and.callFake((key: string) =>
        key === 'common.unknownCategory' ? '不明' : key
      );
      fixture.componentRef.setInput('categories', mockCategories);
      fixture.componentRef.setInput('suggestedCategoryId', 'nonexistent');
      fixture.detectChanges();

      expect(component.categoryName()).toBe('不明');
    });
  });

  describe('categoryIcon', () => {
    it('should return category icon when found', () => {
      fixture.componentRef.setInput('categories', mockCategories);
      fixture.componentRef.setInput('suggestedCategoryId', 'food');
      fixture.detectChanges();

      expect(component.categoryIcon()).toBe('restaurant');
    });

    it('should return default icon when category not found', () => {
      fixture.componentRef.setInput('categories', mockCategories);
      fixture.componentRef.setInput('suggestedCategoryId', 'nonexistent');
      fixture.detectChanges();

      expect(component.categoryIcon()).toBe('category');
    });
  });

  describe('categoryColor', () => {
    it('should return category color when found', () => {
      fixture.componentRef.setInput('categories', mockCategories);
      fixture.componentRef.setInput('suggestedCategoryId', 'food');
      fixture.detectChanges();

      expect(component.categoryColor()).toBe('#FF5722');
    });

    it('should return default color when category not found', () => {
      fixture.componentRef.setInput('categories', mockCategories);
      fixture.componentRef.setInput('suggestedCategoryId', 'nonexistent');
      fixture.detectChanges();

      expect(component.categoryColor()).toBe(CATEGORY_FALLBACK_COLOR);
    });
  });

  describe('a correction after the first check', () => {
    it('moves the name, the icon and the colour to the corrected category', () => {
      fixture.componentRef.setInput('categories', mockCategories);
      fixture.componentRef.setInput('suggestedCategoryId', 'food');
      fixture.detectChanges();
      expect(component.categoryName()).toBe('Food & Dining');

      fixture.componentRef.setInput('suggestedCategoryId', 'transport');
      fixture.detectChanges();

      expect(component.categoryName()).toBe('Transportation');
      expect(component.categoryIcon()).toBe('directions_car');
      expect(component.categoryColor()).toBe('#2196F3');
    });

    it('re-grades the dot when the confidence changes', () => {
      fixture.componentRef.setInput('confidence', 0.4);
      fixture.detectChanges();
      expect(component.confidenceClass()).toBe('low-confidence');

      fixture.componentRef.setInput('confidence', 1);
      fixture.detectChanges();

      expect(component.confidenceClass()).toBe('high-confidence');
      expect(component.confidencePercent()).toBe(100);
    });
  });

  describe('confidenceClass', () => {
    it('should return high-confidence for >= 0.8', () => {
      fixture.componentRef.setInput('confidence', 0.8);
      fixture.detectChanges();

      expect(component.confidenceClass()).toBe('high-confidence');
    });

    it('should return high-confidence for > 0.8', () => {
      fixture.componentRef.setInput('confidence', 0.95);
      fixture.detectChanges();

      expect(component.confidenceClass()).toBe('high-confidence');
    });

    it('should return medium-confidence for >= 0.5 and < 0.8', () => {
      fixture.componentRef.setInput('confidence', 0.5);
      fixture.detectChanges();

      expect(component.confidenceClass()).toBe('medium-confidence');
    });

    it('should return medium-confidence for 0.7', () => {
      fixture.componentRef.setInput('confidence', 0.7);
      fixture.detectChanges();

      expect(component.confidenceClass()).toBe('medium-confidence');
    });

    it('should return low-confidence for < 0.5', () => {
      fixture.componentRef.setInput('confidence', 0.4);
      fixture.detectChanges();

      expect(component.confidenceClass()).toBe('low-confidence');
    });

    it('should return low-confidence for 0', () => {
      fixture.componentRef.setInput('confidence', 0);
      fixture.detectChanges();

      expect(component.confidenceClass()).toBe('low-confidence');
    });
  });

  describe('confidencePercent', () => {
    it('should return rounded percentage', () => {
      fixture.componentRef.setInput('confidence', 0.756);
      fixture.detectChanges();

      expect(component.confidencePercent()).toBe(76);
    });

    it('should handle 0', () => {
      fixture.componentRef.setInput('confidence', 0);
      fixture.detectChanges();

      expect(component.confidencePercent()).toBe(0);
    });

    it('should handle 1', () => {
      fixture.componentRef.setInput('confidence', 1);
      fixture.detectChanges();

      expect(component.confidencePercent()).toBe(100);
    });
  });

  describe('confidenceTooltip', () => {
    beforeEach(() => fixture.componentRef.setInput('source', 'reported'));

    it('should return the high confidence key', () => {
      fixture.componentRef.setInput('confidence', 0.9);
      fixture.detectChanges();

      expect(component.confidenceTooltip()).toContain('confidenceHigh');
    });

    it('should return the medium confidence key', () => {
      fixture.componentRef.setInput('confidence', 0.6);
      fixture.detectChanges();

      expect(component.confidenceTooltip()).toContain('confidenceMedium');
    });

    it('should return the low confidence key', () => {
      fixture.componentRef.setInput('confidence', 0.3);
      fixture.detectChanges();

      expect(component.confidenceTooltip()).toContain('confidenceLow');
    });
  });

  describe('confidenceTooltip, by the source of the grade', () => {
    const tooltip = (confidence: number, source?: CategorySource) => {
      fixture.componentRef.setInput('confidence', confidence);
      fixture.componentRef.setInput('source', source);
      fixture.detectChanges();
      return component.confidenceTooltip();
    };

    it('names each source with its own sentence, whatever the grade', () => {
      expect(tooltip(0.95, 'memory')).toBe('import.categoryFromMemory');
      expect(tooltip(1, 'reviewer')).toBe('import.categoryByYou');
      expect(tooltip(1, 'backup')).toBe('import.categoryFromBackup');
      expect(tooltip(1, 'file')).toBe('import.categoryFromFile');
      expect(tooltip(0.8, 'reader')).toBe('import.categoryFromReader');
      expect(tooltip(0.92, 'device')).toBe('import.categoryFromDevice');
      expect(tooltip(0.8, 'model')).toBe('import.categoryFromModel');
      expect(tooltip(0.4, 'device')).toBe('import.categoryFromDevice');
    });

    it('keeps the band sentences, and their percentage, for an answer that reported one', () => {
      expect(tooltip(0.9, 'reported')).toContain('confidenceHigh');
      expect(tooltip(0.6, 'reported')).toContain('confidenceMedium');
      expect(tooltip(0.3, 'reported')).toContain('confidenceLow');
    });

    it('says a category was suggested, or that none could be, where nothing names the source', () => {
      expect(tooltip(0.8)).toBe('import.categorySuggested');
      expect(tooltip(0.5)).toBe('import.categorySuggested');
      expect(tooltip(0.3)).toBe('import.categoryUnresolved');
      expect(tooltip(0.1)).toBe('import.categoryUnresolved');
      expect(tooltip(0)).toBe('import.categoryUnresolved');
    });

    it('leaves the dot\'s band to the grade alone', () => {
      tooltip(0.95, 'memory');
      expect(component.confidenceClass()).toBe('high-confidence');
      tooltip(0.4, 'device');
      expect(component.confidenceClass()).toBe('low-confidence');
      tooltip(0.6);
      expect(component.confidenceClass()).toBe('medium-confidence');
    });

    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`quotes a percentage in ${locale} only for a reported answer`, () => {
        const t = catalogTranslator(locale, { strict: true });
        const sourced = [
          'import.categoryFromMemory', 'import.categoryByYou', 'import.categoryFromBackup',
          'import.categoryFromFile', 'import.categoryFromReader', 'import.categoryFromDevice',
          'import.categoryFromModel', 'import.categorySuggested', 'import.categoryUnresolved',
        ].map(key => t(key, { percent: 95 }));
        for (const sentence of sourced) {
          expect(sentence).not.toMatch(/[0-9０-９%％]/);
          expect(sentence).not.toContain('{{');
        }
        expect(new Set(sourced).size).withContext('nine sentences, no two alike').toBe(9);
        for (const key of ['import.confidenceHigh', 'import.confidenceMedium', 'import.confidenceLow']) {
          expect(t(key, { percent: 95 })).toContain('95');
        }
      });

      it(`names the AI in every sentence of a categorizer's answer, and claims no confidence of it, in ${locale}`, () => {
        const t = catalogTranslator(locale, { strict: true });
        const { source, claim } = CATEGORIZER_WORDS[locale];
        const keys = ['import.confidenceHigh', 'import.confidenceMedium', 'import.confidenceLow', 'import.categoryFromModel'];
        for (const key of keys) {
          const sentence = t(key, { percent: 72 });
          expect(sentence).withContext(`${key} names the AI`).toMatch(source);
          expect(unquoted(locale, sentence)).withContext(`${key} claims no confidence`).not.toMatch(claim);
        }
      });

      it(`tells a claim of confidence from a quote of the AI's own number, in ${locale}`, () => {
        const { claim } = CATEGORIZER_WORDS[locale];
        for (const sentence of CLAIMS_AND_QUOTES[locale].claims) {
          expect(unquoted(locale, sentence)).withContext(`refuses: ${sentence}`).toMatch(claim);
        }
        for (const sentence of CLAIMS_AND_QUOTES[locale].quotes) {
          expect(unquoted(locale, sentence)).withContext(`lets pass: ${sentence}`).not.toMatch(claim);
        }
      });

      it(`says the AI's number was only so much in the medium and low bands, and not in the high one, in ${locale}`, () => {
        const t = catalogTranslator(locale, { strict: true });
        const { only } = BAND_WORDS[locale];
        expect(t('import.confidenceHigh', { percent: 85 })).withContext('import.confidenceHigh').not.toMatch(only);
        expect(t('import.confidenceMedium', { percent: 72 })).withContext('import.confidenceMedium').toMatch(only);
        expect(t('import.confidenceLow', { percent: 30 })).withContext('import.confidenceLow').toMatch(only);
      });

      it(`asks the reader to check the category the chip shows in the medium and low bands, in ${locale}`, () => {
        const t = catalogTranslator(locale, { strict: true });
        const { check } = BAND_WORDS[locale];
        expect(t('import.confidenceMedium', { percent: 72 })).withContext('import.confidenceMedium').toMatch(check);
        expect(t('import.confidenceLow', { percent: 30 }))
          .withContext('import.confidenceLow: the chip shows the AI\'s category, so the sentence asks for a check, not a pick')
          .toMatch(check);
      });
    }

    for (const locale of ['ja', 'tc'] as const) {
      it(`sets the dash straight after the full-width bracket that quotes the AI's number, in ${locale}`, () => {
        const t = catalogTranslator(locale, { strict: true });
        for (const key of ['import.confidenceHigh', 'import.confidenceMedium', 'import.confidenceLow']) {
          expect(t(key, { percent: 72 }))
            .withContext(`${key}: a full-width bracket carries its own space, as every other one before a dash in the catalog does`)
            .not.toMatch(/[）」』]\s+—/);
        }
      });
    }
  });

  describe('selectCategory', () => {
    it('should emit categoryChanged event', () => {
      fixture.detectChanges();
      spyOn(component.categoryChanged, 'emit');

      component.selectCategory('transport');

      expect(component.categoryChanged.emit).toHaveBeenCalledWith('transport');
    });
  });
});

describe('CategorySuggestionComponent, the chip through its own template', () => {
  let fixture: ComponentFixture<CategorySuggestionComponent>;

  const name = () => (fixture.nativeElement.querySelector('.category-name') as HTMLElement).textContent?.trim();
  const icon = () => fixture.nativeElement.querySelector('.category-icon') as HTMLElement;
  const dot = () => fixture.nativeElement.querySelector('.confidence-dot') as HTMLElement;
  const chip = () => fixture.nativeElement.querySelector('.category-button') as HTMLButtonElement;
  /** The dot's sentence as a screen reader has it: the description of the category button. */
  const sentenceSaid = () => accessibleDescription(chip());
  const label = () => fixture.nativeElement.querySelector('.mdc-button__label') as HTMLElement;
  const caret = () => fixture.nativeElement.querySelector('.dropdown-icon') as HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CategorySuggestionComponent],
      providers: [provideNoMotion()],
    }).compileComponents();

    fixture = TestBed.createComponent(CategorySuggestionComponent);
    fixture.componentRef.setInput('categories', mockCategories);
    fixture.componentRef.setInput('suggestedCategoryId', 'food');
    fixture.componentRef.setInput('confidence', 0.4);
    fixture.detectChanges();
  });

  /**
   * The inline colour a glyph of `color` is given on `surface` in `scheme`:
   * the category's own colour, corrected to read on that surface.
   */
  function glyphColour(color: string, surface: CategorySurface, scheme: EffectiveTheme): string {
    const probe = document.createElement('span');
    probe.style.color = categoryGlyphColor(color, surface, scheme);
    return probe.style.color;
  }

  /** The chip's glyph is drawn in `color`, corrected for the review card, in both themes. */
  function expectGlyphIn(color: string): void {
    for (const scheme of AUDIT_SCHEMES) {
      withScheme(TestBed.inject(ThemeService), scheme, () => {
        fixture.detectChanges();
        expect(icon().style.color).withContext(scheme).toBe(glyphColour(color, 'reviewCard', scheme));
      });
    }
  }

  it('describes the category button of each row on the page by the sentence of its own row', () => {
    const sentenceId = (): string => {
      const id = chip().getAttribute('aria-describedby');
      expect(id).withContext('the id the button is described by').toBeTruthy();
      expect((fixture.nativeElement as HTMLElement).querySelector(`.cdk-visually-hidden[id="${id}"]`)).withContext("its own row's sentence").not.toBeNull();
      return id!;
    };

    const one = sentenceId();
    fixture = TestBed.createComponent(CategorySuggestionComponent);
    fixture.componentRef.setInput('categories', mockCategories);
    fixture.componentRef.setInput('suggestedCategoryId', 'transport');
    fixture.detectChanges();

    expect(sentenceId()).not.toBe(one);
  });

  it('renders the suggested category', () => {
    expect(name()).toBe('Food & Dining');
    expect(icon().textContent?.trim()).toBe('restaurant');
    expectGlyphIn('#FF5722');
  });

  it('moves the rendered name, icon and colour to a corrected category', () => {
    fixture.componentRef.setInput('suggestedCategoryId', 'transport');
    fixture.detectChanges();

    expect(name()).toBe('Transportation');
    expect(icon().textContent?.trim()).toBe('directions_car');
    expectGlyphIn('#2196F3');
  });

  it('turns the dot green once the reviewer has confirmed the category', () => {
    expect(dot().classList.contains('low-confidence')).withContext('the model\'s own grade').toBeTrue();

    fixture.componentRef.setInput('confidence', 1);
    fixture.detectChanges();

    expect(dot().classList.contains('high-confidence')).toBeTrue();
    expect(dot().classList.contains('low-confidence')).toBeFalse();
    expect(sentenceSaid()).toBe('import.categorySuggested');

    fixture.componentRef.setInput('source', 'reviewer');
    fixture.detectChanges();

    expect(sentenceSaid()).toBe('import.categoryByYou');
  });

  for (const locale of ['en', 'ja', 'tc'] as const) {
    it(`says the AI suggested the category, with no percent, for a grade the answer did not carry, in ${locale}`, () => {
      const t = catalogTranslator(locale, { strict: true });
      spyOn(TestBed.inject(TranslationService), 't').and.callFake((key, params) =>
        key.startsWith('import.') ? t(key, params) : key
      );
      fixture.componentRef.setInput('confidence', 0.8);
      fixture.componentRef.setInput('source', 'model');
      fixture.detectChanges();

      const sentence = sentenceSaid();
      expect(sentence).toBe(t('import.categoryFromModel'));
      expect(accessibleName(chip())).withContext('the button, still named by the category it shows').toBe('Food & Dining');
      expect(sentence).not.toMatch(/[0-9０-９%％]/);
    });
  }

  it('hides the dot, a 10px mark no key reaches, from a screen reader, and says its sentence once, as the description of the button beside it', () => {
    expect(dot().getAttribute('aria-hidden')).toBe('true');
    expect(dot().hasAttribute('role')).withContext('no image role on a hidden mark').toBeFalse();
    expect(dot().hasAttribute('aria-label')).toBeFalse();
    expect(dot().hasAttribute('tabindex')).withContext('no tab stop a row').toBeFalse();
    expect(sentenceSaid()).toBe('import.categoryUnresolved');
    expect(chip().hasAttribute('aria-label')).withContext('the name, left to the words the button shows').toBeFalse();
  });

  describe("the dot's sentence, for a reader who comes by keyboard", () => {
    const surfaces = () => Array.from(document.querySelectorAll<HTMLElement>('.mat-mdc-tooltip-surface'));
    const tip = () => fixture.debugElement.query(By.css('.confidence-dot')).injector.get(MatTooltip);

    async function until(done: () => boolean): Promise<void> {
      const deadline = Date.now() + 2000;
      while (!done() && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 5));
    }

    afterEach(() => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      document.querySelectorAll('.cdk-overlay-container').forEach(container => container.replaceChildren());
    });

    it('opens when a focus that draws an indicator reaches the category button, and closes when focus leaves it', async () => {
      const sentence = tip();
      expect(sentence._isTooltipVisible()).withContext('closed before the keyboard arrives').toBeFalse();

      TestBed.inject(FocusMonitor).focusVia(chip(), 'keyboard');
      expect(chip().matches(':focus-visible')).withContext('the focus indicator shows').toBeTrue();
      await until(() => sentence._isTooltipVisible());
      fixture.detectChanges();

      expect(sentence._isTooltipVisible()).withContext('the sentence, open').toBeTrue();
      expect(surfaces().map(surface => surface.textContent?.trim())).toEqual(['import.categoryUnresolved']);

      chip().blur();
      await until(() => !sentence._isTooltipVisible());

      expect(sentence._isTooltipVisible()).withContext('the sentence, closed').toBeFalse();
    });

    it('closes on Escape, focus staying on the button', async () => {
      const sentence = tip();
      TestBed.inject(FocusMonitor).focusVia(chip(), 'keyboard');
      await until(() => sentence._isTooltipVisible());
      expect(sentence._isTooltipVisible()).withContext('precondition: open').toBeTrue();

      pressKey(chip(), 'Escape', { legacyKeyCode: true });
      await until(() => !sentence._isTooltipVisible());

      expect(sentence._isTooltipVisible()).toBeFalse();
      expect(document.activeElement).toBe(chip());
    });

    it('stays shut for a focus that draws no indicator, as a tap leaves one', async () => {
      const sentence = tip();
      const noIndicator: FocusOptions = { focusVisible: false };

      TestBed.inject(FocusMonitor).focusVia(chip(), 'touch', noIndicator);
      await fixture.whenStable();
      for (let i = 0; i < 10; i++) await new Promise(resolve => setTimeout(resolve, 10));

      expect(sentence._isTooltipVisible()).toBeFalse();
      expect(surfaces()).toEqual([]);
    });
  });

  it('draws each confidence level\'s dot in its token at 3:1 or better on an unchecked, a checked and a flagged card, in both themes', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    const levels = [
      [0.9, 'high-confidence', '--color-success-text'],
      [0.6, 'medium-confidence', '--color-warning-text'],
      [0.4, 'low-confidence', '--color-error'],
    ] as const;
    const cards = ['--surface-background', '--surface-review-selected', '--surface-review-duplicate'];

    for (const [confidence, level, token] of levels) {
      fixture.componentRef.setInput('confidence', confidence);
      fixture.detectChanges();
      expect(dot().classList.contains(level)).withContext(level).toBeTrue();
      for (const card of cards) {
        host.style.backgroundColor = `var(${card})`;
        for (const theme of ['light', 'dark'] as const) {
          withTheme(theme, () => {
            settleAnimations(document);
            expect(getComputedStyle(dot()).backgroundColor).withContext(`${theme} ${level}`).toBe(tokenValue(token, 'background-color'));
            expect(ratio(paintedBackground(dot()), paintedBackground(dot().parentElement!)))
              .withContext(`${theme} ${level} dot on ${card}`)
              .toBeGreaterThanOrEqual(3);
          });
        }
      }
    }
  });

  it('draws the caret in the name\'s colour at AA or better on an unchecked, a checked and a flagged card, in both themes', () => {
    const host = fixture.nativeElement as HTMLElement;
    host.style.display = 'block';
    const cards = ['--surface-background', '--surface-review-selected', '--surface-review-duplicate'];
    const nameNode = fixture.nativeElement.querySelector('.category-name') as HTMLElement;

    for (const card of cards) {
      host.style.backgroundColor = `var(${card})`;
      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          settleAnimations(document);
          expect(paintedColor(caret())).withContext(`${theme} caret on ${card}, against the name`).toEqual(paintedColor(nameNode));
          expect(ratio(paintedColor(caret()), paintedBackground(caret())))
            .withContext(`${theme} caret on ${card}`)
            .toBeGreaterThanOrEqual(4.5);
        });
      }
    }
  });

  it('projects the caret after the name', () => {
    const follows = (a: Element, b: Element) =>
      !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

    expect(follows(icon(), label())).withContext('label after the category icon').toBeTrue();
    expect(follows(label(), caret())).withContext('caret after the label').toBeTrue();
  });

  describe('the open menu', () => {
    afterEach(() => {
      document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
    });

    /** A computed colour as the whole channels it is painted in. */
    function rounded(computed: string): Rgb {
      const [r, g, b] = channels(computed).rgb;
      return [Math.round(r), Math.round(g), Math.round(b)];
    }

    it('marks the current category on --surface-menu-current, in both themes', () => {
      fixture.componentRef.setInput('suggestedCategoryId', 'transport');
      fixture.detectChanges();
      (fixture.nativeElement.querySelector('.category-button') as HTMLElement).click();
      fixture.detectChanges();

      const items = Array.from(
        document.querySelectorAll('.category-menu .mat-mdc-menu-item')
      ) as HTMLElement[];
      const current = items.find(item => item.classList.contains('selected'));
      expect(current?.textContent).withContext('the current item').toContain('Transportation');

      for (const theme of ['light', 'dark'] as const) {
        withTheme(theme, () => {
          settleAnimations(document);
          expect(getComputedStyle(current!).backgroundColor)
            .withContext(`${theme} the item's own fill`)
            .toBe(tokenValue('--surface-menu-current', 'background-color'));
          expect(paintedBackground(current!))
            .withContext(`${theme} the item as painted`)
            .toEqual(rounded(tokenValue('--surface-menu-current', 'background-color')));
        });
      }
    });

    it('draws each glyph at AA or better on an item at rest, on the current item and on a keyboard-focused item, in both themes', () => {
      const probes: Category[] = Object.entries(GLYPH_PROBE_COLOURS).map(([scheme, color], i) => ({
        ...mockCategories[0],
        id: `probe-${scheme}`,
        name: `Probe ${scheme}`,
        color,
        order: 10 + i,
      }));
      fixture.componentRef.setInput('categories', [...mockCategories, ...probes]);
      const trigger = fixture.debugElement.query(By.directive(MatMenuTrigger)).injector.get(MatMenuTrigger);

      for (const scheme of AUDIT_SCHEMES) {
        withScheme(TestBed.inject(ThemeService), scheme, () => {
          for (const current of probes) {
            fixture.componentRef.setInput('suggestedCategoryId', current.id);
            fixture.detectChanges();
            trigger.openMenu();
            fixture.detectChanges();
            const items = fixture.debugElement
              .queryAll(By.directive(MatMenuItem))
              .map(node => node.injector.get(MatMenuItem));
            expect(items.length).withContext('one item per top-level active category').toBe(5);

            for (const focused of items) {
              focused.focus('keyboard');
              fixture.detectChanges();
              expect(focused._getHostElement().classList.contains('cdk-keyboard-focused'))
                .withContext(`${scheme} the keyboard is on ${focused.getLabel()}`)
                .toBeTrue();
              for (const item of items) {
                const host = item._getHostElement();
                const glyph = host.querySelector('mat-icon') as HTMLElement;
                const state =
                  item === focused ? 'keyboard-focused' : host.classList.contains('selected') ? 'current' : 'at rest';
                expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
                  .withContext(`${scheme} ${current.color} current, ${item.getLabel()} ${state}`)
                  .toBeGreaterThanOrEqual(4.5);
              }
            }
            trigger.closeMenu();
            fixture.detectChanges();
          }
        });
      }
    });
  });
});
