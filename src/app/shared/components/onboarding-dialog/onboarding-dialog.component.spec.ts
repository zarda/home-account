import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';

import { OnboardingDialogComponent } from './onboarding-dialog.component';
import { TranslationService } from '../../../core/services/translation.service';
import {
  accessibleName,
  provideNoMotion,
  actionRowLook,
  expectNotStacked,
  expectSharedRow,
  readDialogActions,
  stackedLook,
} from '../../../core/services/testing';

describe('OnboardingDialogComponent', () => {
  let fixture: ComponentFixture<OnboardingDialogComponent>;
  let component: OnboardingDialogComponent;
  let dialogRef: jasmine.SpyObj<MatDialogRef<OnboardingDialogComponent>>;

  beforeEach(async () => {
    dialogRef = jasmine.createSpyObj('MatDialogRef', ['close']);
    const translationService = jasmine.createSpyObj('TranslationService', ['t']);
    translationService.t.and.callFake((key: string, params?: Record<string, string | number>) =>
      params ? `${key} ${JSON.stringify(params)}` : key
    );

    await TestBed.configureTestingModule({
      imports: [OnboardingDialogComponent],
      providers: [
        { provide: MatDialogRef, useValue: dialogRef },
        { provide: TranslationService, useValue: translationService },
        provideNoMotion(),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(OnboardingDialogComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('opens on the welcome step', () => {
    expect(component.step()).toBe(0);
    expect(component.isFirstStep()).toBeTrue();
    expect(component.isLastStep()).toBeFalse();
  });

  it('walks forward to the last step and stops there', () => {
    component.next();
    expect(component.step()).toBe(1);

    component.next();
    expect(component.step()).toBe(2);
    expect(component.isLastStep()).toBeTrue();

    component.next();
    expect(component.step()).toBe(2);
  });

  it('walks back to the first step and stops there', () => {
    component.next();
    component.next();

    component.back();
    expect(component.step()).toBe(1);

    component.back();
    expect(component.step()).toBe(0);

    component.back();
    expect(component.step()).toBe(0);
  });

  it('offers a skip only while there is something left to read', () => {
    expect(component.canSkip()).toBeTrue();
    component.next();
    expect(component.canSkip()).toBeTrue();
    component.next();
    expect(component.canSkip()).toBeFalse();
  });

  it('closes with no result when skipped', () => {
    component.skip();
    expect(dialogRef.close).toHaveBeenCalledWith();
  });

  it('closes with no result when finished', () => {
    component.done();
    expect(dialogRef.close).toHaveBeenCalledWith();
  });

  it('closes asking for an add-transaction flow', () => {
    component.addFirst();
    expect(dialogRef.close).toHaveBeenCalledWith('add');
  });

  it('closes asking for a receipt scan', () => {
    component.scanFirst();
    expect(dialogRef.close).toHaveBeenCalledWith('scan');
  });

  it('renders one pane at a time', () => {
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelectorAll('.onboarding-pane').length).toBe(1);
  });

  it('heads the welcome h2 and each pane h3', () => {
    const element: HTMLElement = fixture.nativeElement;
    const outline = (): string[] =>
      Array.from(element.querySelectorAll('h1, h2, h3, h4, h5, h6'), heading =>
        `${heading.tagName.toLowerCase()} ${accessibleName(heading)}`
      );
    const panes: string[][] = [];
    for (let pane = 0; pane < component.totalSteps; pane++) {
      if (pane > 0) {
        component.next();
        fixture.detectChanges();
      }
      panes.push(outline());
    }

    expect(panes)
      .withContext("each pane's headings, each read as its level and the name a reader hears, the title's icon aside")
      .toEqual([
        ['h2 onboarding.title', 'h3 onboarding.welcomeTitle'],
        ['h2 onboarding.title', 'h3 onboarding.waysTitle'],
        ['h2 onboarding.title', 'h3 onboarding.startTitle'],
      ]);
  });

  it('announces the localized step count from a status region', () => {
    const element: HTMLElement = fixture.nativeElement;
    const indicator = element.querySelector('.step-indicator');

    expect(indicator?.getAttribute('role')).toBe('status');
    expect(indicator?.hasAttribute('aria-label')).toBeFalse();

    expect(indicator?.querySelector('.step-sentence')?.textContent?.trim()).toBe(
      'onboarding.stepOf {"current":1,"total":3}'
    );

    const glyph = indicator?.querySelector('[aria-hidden="true"]');
    expect(glyph?.textContent?.trim()).toBe('1/3');
  });

  it('re-announces the step count when the pane advances', () => {
    const element: HTMLElement = fixture.nativeElement;

    component.next();
    fixture.detectChanges();

    const indicator = element.querySelector('.step-indicator');
    expect(indicator?.querySelector('.step-sentence')?.textContent?.trim()).toBe(
      'onboarding.stepOf {"current":2,"total":3}'
    );
    expect(indicator?.querySelector('[aria-hidden="true"]')?.textContent?.trim()).toBe('2/3');
  });

  it('clips the step sentence as every visually hidden label is, and keeps it the status text', () => {
    const indicator = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('.step-indicator');
    expect(indicator).withContext('the status region').not.toBeNull();
    const sentence = indicator!.querySelector<HTMLElement>(':scope > span:not([aria-hidden="true"])');
    expect(sentence).withContext('the step sentence').not.toBeNull();

    expect(getComputedStyle(sentence!).clipPath).withContext("the mixin's clip").toBe('inset(50%)');
    expect(sentence!.getBoundingClientRect().width).withContext("the sentence's box, px").toBeLessThanOrEqual(1);
    const reading = Array.from(indicator!.children).map(child => accessibleName(child)).filter(Boolean);
    expect(reading).withContext("the status region's text").toEqual(['onboarding.stepOf {"current":1,"total":3}']);
  });

  describe('focus as a step changes, the footer button it was on giving way (real template)', () => {
    const footerButton = (words: string): HTMLButtonElement | undefined =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('mat-dialog-actions button')).find(
        button => button.textContent?.trim() === words
      );

    /** Focuses the footer button showing `words`, presses it, and lets the step's render settle. */
    function press(words: string): void {
      const button = footerButton(words);
      expect(button).withContext(`the footer's ${words}`).toBeDefined();
      button?.focus();
      button?.click();
      fixture.detectChanges();
      TestBed.tick();
    }

    it('keeps focus on Next to the middle step, then hands it to Done as Next gives way to it on the last', () => {
      press('common.next');
      expect(document.activeElement).withContext('focus on the middle step, Next still standing').toBe(footerButton('common.next') ?? null);

      press('common.next');
      expect(footerButton('common.next')).withContext('Next, on the last step').toBeUndefined();
      expect(document.activeElement).withContext('focus on the last step').toBe(footerButton('common.done') ?? null);
    });

    it('keeps focus on Back to the middle step, then hands it to Next as Back gives way on the first', () => {
      component.next();
      component.next();
      fixture.detectChanges();

      press('common.back');
      expect(document.activeElement).withContext('focus on the middle step, Back still standing').toBe(footerButton('common.back') ?? null);

      press('common.back');
      expect(footerButton('common.back')).withContext('Back, on the first step').toBeUndefined();
      expect(document.activeElement).withContext('focus on the first step').toBe(footerButton('common.next') ?? null);
    });
  });

  it('exposes both starting actions only on the last step', () => {
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.start-add')).toBeNull();

    component.next();
    component.next();
    fixture.detectChanges();

    expect(element.querySelector('.start-add')).not.toBeNull();
    expect(element.querySelector('.start-scan')).not.toBeNull();
  });

  it('gives its actions the shared padding, gap and line, and the phone rule leaves its row unstacked, each button at its own width', async () => {
    await readDialogActions(OnboardingDialogComponent, {}, container => {
      expectSharedRow(actionRowLook(container), 'the welcome');
      expectNotStacked(stackedLook(container), 'the welcome');
    });
  });

  describe('one filled button a step (real template)', () => {
    const kindOf = (button: HTMLElement): string =>
      button.classList.contains('mat-mdc-unelevated-button')
        ? 'filled'
        : button.classList.contains('mat-mdc-outlined-button')
          ? 'stroked'
          : button.classList.contains('mat-mdc-button')
            ? 'text'
            : 'other';

    const buttons = (): HTMLButtonElement[] =>
      Array.from((fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button.mat-mdc-button-base'));

    const kindsByClass = (): Record<string, string> => {
      const found: Record<string, string> = {};
      for (const button of buttons()) {
        const name = ['next-action', 'done-action', 'back-action', 'skip-action', 'start-add', 'start-scan'].find(c =>
          button.classList.contains(c)
        );
        if (name) found[name] = kindOf(button);
      }
      return found;
    };

    const filled = (): string[] => buttons().filter(button => kindOf(button) === 'filled').map(button => button.className);

    function goTo(step: number): void {
      while (component.step() < step) component.next();
      fixture.detectChanges();
    }

    it('holds Next as the one filled button on the first step', () => {
      expect(filled().length).withContext('filled buttons on the first step').toBe(1);
      expect(kindsByClass()).toEqual({ 'next-action': 'filled', 'skip-action': 'text' });
    });

    it('holds Next as the one filled button on the middle step', () => {
      goTo(1);
      expect(filled().length).withContext('filled buttons on the middle step').toBe(1);
      expect(kindsByClass()).toEqual({ 'next-action': 'filled', 'back-action': 'text', 'skip-action': 'text' });
    });

    it('holds Add a transaction as the one filled button on the last step, Done stroked beside it', () => {
      goTo(2);
      expect(filled().length).withContext('filled buttons on the last step').toBe(1);
      expect(kindsByClass()).toEqual({
        'start-add': 'filled',
        'start-scan': 'stroked',
        'back-action': 'text',
        'done-action': 'stroked',
      });
    });

    it('keeps the last step in the same order of focus and Done under the same words', () => {
      goTo(2);
      const element: HTMLElement = fixture.nativeElement;
      const names = ['start-add', 'start-scan', 'back-action', 'done-action'];
      const order = Array.from(element.querySelectorAll<HTMLElement>('button:not([disabled])')).map(
        button => names.find(c => button.classList.contains(c)) ?? (button.closest('app-dialog-header') ? 'close' : 'other')
      );
      expect(order).toEqual(['close', 'start-add', 'start-scan', 'back-action', 'done-action']);
      const done = element.querySelector('.done-action');
      expect(done?.textContent?.trim()).toBe('common.done');
    });
  });
});
