import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, flush } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatSelect } from '@angular/material/select';

import { SplitPartsComponent } from './split-parts.component';
import { CurrencyService } from '../../../../core/services/currency.service';
import { TranslationService } from '../../../../core/services/translation.service';
import { ThemeService } from '../../../../core/services/theme.service';
import { Category, SplitPart } from '../../../../models';
import {
  AUDIT_SCHEMES,
  GLYPH_PROBE_COLOURS,
  accessibleName,
  catalogTranslationStub,
  catalogTranslator,
  chooseOption,
  createCategory,
  eachOptionState,
  holdsShownWords,
  paintedBackground,
  paintedColor,
  ratio,
  tokenValue,
  withScheme,
  provideNoMotion,
} from '../../../../core/services/testing';

/** What formatCurrency answers here, so a footer assertion pins the call, not Intl. */
const FORMATTED = '<money>';

/**
 * Bindings move through signals: an undeclared change-detection strategy is
 * OnPush, so a host that reassigns a plain field would never re-render.
 */
@Component({
  standalone: true,
  imports: [SplitPartsComponent],
  template: `
    <app-split-parts
      [categories]="categories()"
      [currency]="currency()"
      [total]="total()"
      [(parts)]="parts"
    />
  `,
})
class HostComponent {
  readonly categories = signal<Category[]>([]);
  readonly currency = signal('USD');
  readonly total = signal(100);
  readonly parts = signal<SplitPart[]>([]);
}

describe('SplitPartsComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let formatCurrency: jasmine.Spy;

  const food = createCategory({ id: 'cat-food', name: 'categoryNames.food', type: 'expense' });
  const home = createCategory({ id: 'cat-home', name: 'categoryNames.home', type: 'expense' });

  const t = (key: string, params?: Record<string, string | number>): string =>
    params ? `${key}${JSON.stringify(params)}` : key;

  const element = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const addButton = (): HTMLButtonElement => element().querySelector<HTMLButtonElement>('[data-split-add]')!;
  const rows = (): HTMLElement[] => Array.from(element().querySelectorAll<HTMLElement>('[data-split-row]'));
  const removeButtons = (): HTMLButtonElement[] =>
    Array.from(element().querySelectorAll<HTMLButtonElement>('[data-split-remove]'));
  const footer = (): HTMLElement | null => element().querySelector<HTMLElement>('[data-split-footer]');
  const amountInput = (index: number): HTMLInputElement =>
    rows()[index].querySelector<HTMLInputElement>('input[type="number"]')!;
  const select = (index: number): MatSelect =>
    fixture.debugElement.queryAll(By.directive(MatSelect))[index].injector.get(MatSelect);

  /** Call inside fakeAsync: the panel opens on the overlay's own schedule. */
  function openPanel(index: number): void {
    rows()[index].querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click();
    fixture.detectChanges();
    flush();
  }

  function render(): void {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    host.categories.set([food, home]);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    formatCurrency = jasmine.createSpy('formatCurrency').and.returnValue(FORMATTED);

    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideNoMotion(),
        { provide: TranslationService, useValue: { t } },
        { provide: CurrencyService, useValue: { formatCurrency } },
      ],
    }).compileComponents();
  });

  afterEach(() => {
    document.querySelectorAll('.cdk-overlay-container').forEach(node => node.remove());
  });

  describe('with no parts', () => {
    it('offers the split and shows no rows', () => {
      render();

      expect(addButton().textContent).toContain('transactions.splitAcross');
      expect(rows().length).toBe(0);
    });

    it('shows no remainder line', () => {
      render();

      expect(footer()).toBeNull();
    });
  });

  describe('adding a part', () => {
    it('adds one empty row', () => {
      render();

      addButton().click();
      fixture.detectChanges();

      expect(host.parts()).toEqual([{ categoryId: '', amount: 0 }]);
      expect(rows().length).toBe(1);
      expect(amountInput(0).value).toBe('');
    });

    it("moves focus to the new row's category select", async () => {
      render();

      addButton().click();
      await fixture.whenStable();
      TestBed.tick();

      expect(document.activeElement).toBe(rows()[0].querySelector('mat-select'));
    });

    it('lists only the categories it was handed, each by its name alone', () => {
      render();
      addButton().click();
      fixture.detectChanges();

      expect(select(0).options.map(option => option.viewValue))
        .toEqual(['categoryNames.food', 'categoryNames.home']);
    });

    it('reads only the picked name in the closed field', fakeAsync(() => {
      render();
      addButton().click();
      fixture.detectChanges();

      openPanel(0);
      document.querySelectorAll<HTMLElement>('mat-option')[0].click();
      fixture.detectChanges();
      flush();

      expect(host.parts()).toEqual([{ categoryId: 'cat-food', amount: 0 }]);
      expect(rows()[0].querySelector('.mat-mdc-select-value-text')?.textContent?.trim())
        .toBe('categoryNames.food');
    }));

    it('sizes each option icon at --text-xl, a square of it', fakeAsync(() => {
      render();
      addButton().click();
      fixture.detectChanges();

      openPanel(0);

      const icons = Array.from(document.querySelectorAll<HTMLElement>('mat-option mat-icon'));
      expect(icons.length).toBe(2);
      for (const icon of icons) {
        const style = getComputedStyle(icon);
        expect(style.fontSize).toBe(tokenValue('--text-xl', 'font-size'));
        expect(style.width).toBe(style.fontSize);
        expect(style.height).toBe(style.fontSize);
      }
    }));
  });

  it("draws each category's glyph at AA or better on its option at rest, active and selected, in both themes", () => {
    render();
    const probes = Object.entries(GLYPH_PROBE_COLOURS).map(([scheme, color]) =>
      createCategory({ id: `probe-${scheme}`, name: `probe-${scheme}`, color, type: 'expense' })
    );
    host.categories.set(probes);
    addButton().click();
    fixture.detectChanges();
    const flush = () => fixture.detectChanges();

    for (const scheme of AUDIT_SCHEMES) {
      withScheme(TestBed.inject(ThemeService), scheme, () => {
        for (const probe of probes) {
          chooseOption(select(0), probe.id, flush);
          expect(host.parts()[0].categoryId).withContext(`${scheme} ${probe.id} picked`).toBe(probe.id);
          eachOptionState(select(0), flush, (option, state) => {
            const glyph = option._getHostElement().querySelector('mat-icon') as HTMLElement;
            expect(ratio(paintedColor(glyph), paintedBackground(glyph)))
              .withContext(`${scheme} ${probe.id} picked, ${option.value} ${state}`)
              .toBeGreaterThanOrEqual(4.5);
          });
        }
      });
    }
  });

  describe("a part's two fields", () => {
    for (const locale of ['en', 'ja', 'tc'] as const) {
      it(`are named by the label each shows and the part's place, six names apart, in ${locale}`, () => {
        const words = catalogTranslator(locale, { strict: true });
        TestBed.overrideProvider(TranslationService, { useValue: catalogTranslationStub(locale) });
        render();
        host.parts.set([
          { categoryId: 'cat-food', amount: 30 },
          { categoryId: 'cat-home', amount: 20 },
          { categoryId: '', amount: 0 },
        ]);
        fixture.detectChanges();
        const fields = rows().map(row =>
          Array.from(row.querySelectorAll<HTMLElement>('mat-form-field')).map(field => ({
            name: accessibleName(field.querySelector('mat-select, input')!),
            shown: field.querySelector('.mdc-floating-label')?.textContent?.trim() ?? '',
          }))
        );

        expect(fields.map(row => row.map(field => field.shown)))
          .withContext('the labels the three rows show')
          .toEqual([1, 2, 3].map(() => [words('transactions.splitPartCategory'), words('transactions.splitPartAmount')]));
        expect(fields.map(row => row.map(field => field.name)))
          .withContext('the names the three rows read')
          .toEqual([1, 2, 3].map(position => [
            words('transactions.splitPartCategoryLabel', { position }),
            words('transactions.splitPartAmountLabel', { position }),
          ]));
        expect(new Set(fields.flat().map(field => field.name)).size).withContext('names that differ').toBe(6);
        fields.forEach((row, index) => {
          for (const { name, shown } of row) {
            expect(holdsShownWords(name, shown, locale)).withContext(`"${name}" holds "${shown}" whole`).toBeTrue();
            expect(name).withContext(`"${name}" says its place`).toContain(String(index + 1));
          }
        });
      });
    }

    it('names the category select on its combobox, which no longer points at the label and the value', () => {
      render();
      host.parts.set([
        { categoryId: 'cat-food', amount: 30 },
        { categoryId: 'cat-home', amount: 20 },
      ]);
      fixture.detectChanges();
      const selects = rows().map(row => row.querySelector<HTMLElement>('mat-select')!);

      expect(selects.map(el => el.getAttribute('role'))).toEqual(['combobox', 'combobox']);
      expect(selects.map(el => el.getAttribute('aria-label'))).toEqual([
        'transactions.splitPartCategoryLabel{"position":1}',
        'transactions.splitPartCategoryLabel{"position":2}',
      ]);
      expect(selects.map(el => el.hasAttribute('aria-labelledby'))).toEqual([false, false]);
      expect([0, 1].map(index => amountInput(index).getAttribute('aria-label'))).toEqual([
        'transactions.splitPartAmountLabel{"position":1}',
        'transactions.splitPartAmountLabel{"position":2}',
      ]);
    });
  });

  describe('removing a part', () => {
    it('names the remove button by its key, carrying the row it removes', () => {
      render();
      host.parts.set([{ categoryId: 'cat-food', amount: 30 }]);
      fixture.detectChanges();

      expect(removeButtons()[0].getAttribute('aria-label'))
        .toBe('transactions.splitRemovePart{"position":1}');
    });

    it('gives each row\'s remove button a name of its own', () => {
      render();
      host.parts.set([
        { categoryId: 'cat-food', amount: 30 },
        { categoryId: 'cat-home', amount: 20 },
      ]);
      fixture.detectChanges();

      expect(removeButtons().map(b => b.getAttribute('aria-label'))).toEqual([
        'transactions.splitRemovePart{"position":1}',
        'transactions.splitRemovePart{"position":2}',
      ]);
    });

    it('gives the remove button a 40px box', () => {
      render();
      host.parts.set([{ categoryId: 'cat-food', amount: 30 }]);
      fixture.detectChanges();

      const box = removeButtons()[0].getBoundingClientRect();
      expect(box.width).toBeGreaterThanOrEqual(40);
      expect(box.height).toBeGreaterThanOrEqual(40);
    });

    it('takes the last row and its remainder line away', () => {
      render();
      host.parts.set([{ categoryId: 'cat-food', amount: 30 }]);
      fixture.detectChanges();

      removeButtons()[0].click();
      fixture.detectChanges();

      expect(host.parts()).toEqual([]);
      expect(rows().length).toBe(0);
      expect(footer()).toBeNull();
    });
  });

  describe('the remainder line', () => {
    it('says what stays on the main category', () => {
      render();
      host.parts.set([{ categoryId: 'cat-food', amount: 30 }]);
      fixture.detectChanges();

      expect(formatCurrency).toHaveBeenCalledWith(70, 'USD');
      expect(footer()!.textContent).toContain(
        `transactions.splitRemainder${JSON.stringify({ amount: FORMATTED })}`
      );
      expect(footer()!.getAttribute('role')).toBeNull();
    });

    it('alerts when the parts leave nothing behind', () => {
      render();
      host.parts.set([{ categoryId: 'cat-food', amount: 100 }]);
      fixture.detectChanges();

      expect(footer()!.textContent).toContain('transactions.splitRemainderInvalid');
      expect(footer()!.getAttribute('role')).toBe('alert');
    });

    it('alerts while a part has no amount', () => {
      render();
      host.parts.set([{ categoryId: 'cat-food', amount: 0 }]);
      fixture.detectChanges();

      expect(footer()!.textContent).toContain('transactions.splitRemainderInvalid');
      expect(footer()!.getAttribute('role')).toBe('alert');
    });

    it('alerts that a category is missing, even with a usable amount', () => {
      render();
      host.parts.set([{ categoryId: '', amount: 30 }]);
      fixture.detectChanges();

      expect(footer()!.textContent).toContain('transactions.splitPartCategoryRequired');
      expect(footer()!.getAttribute('role')).toBe('alert');
    });

    it('names the missing category ahead of the amount when both are wrong', () => {
      render();
      host.parts.set([{ categoryId: '', amount: 100 }]);
      fixture.detectChanges();

      expect(footer()!.textContent).toContain('transactions.splitPartCategoryRequired');
      expect(footer()!.textContent).not.toContain('transactions.splitRemainderInvalid');
    });
  });

  describe('an amount typed in', () => {
    it("rounds to the currency's minor unit", () => {
      render();
      host.currency.set('JPY');
      host.parts.set([{ categoryId: 'cat-food', amount: 0 }]);
      fixture.detectChanges();

      amountInput(0).value = '30.4';
      amountInput(0).dispatchEvent(new Event('change'));
      fixture.detectChanges();

      expect(host.parts()).toEqual([{ categoryId: 'cat-food', amount: 30 }]);
    });

    it('reads a cleared field as no amount', () => {
      render();
      host.parts.set([{ categoryId: 'cat-food', amount: 30 }]);
      fixture.detectChanges();

      amountInput(0).value = '';
      amountInput(0).dispatchEvent(new Event('change'));
      fixture.detectChanges();

      expect(host.parts()).toEqual([{ categoryId: 'cat-food', amount: 0 }]);
    });
  });
});
